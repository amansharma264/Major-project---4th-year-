#pragma once
#include <ArduinoJson.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFiClientSecure.h>
#include "TrustedRoots.h"
#include <mbedtls/md.h>

#include "SetupPage.h"

struct Network {
  String ssid, password, url;
};
Network network;
constexpr int MAX_PROFILES = 5;
Network profiles[MAX_PROFILES];
int profileCount = 0, activeProfile = 0;
Preferences pinStore;
String serverReply, serverNonce;
bool mdnsReady = false;
bool hasNetworkProfile() {
  return network.ssid.length() && network.url.length();
}
Preferences configStore;
WebServer portal(80);
bool storageReady = false, configuring = false, hotspot = false;
unsigned long openedAt = 0, rebootAt = 0;
String serialLine, lastResult;
const unsigned long SETUP_MS = 300000;

void joinNetwork(const Network& n) {
  if (mdnsReady) {
    MDNS.end();
    mdnsReady = false;
  }
  WiFi.setAutoReconnect(false);
  WiFi.disconnect(false, true);
  if (n.ssid.isEmpty() || n.url.isEmpty()) return;
  delay(100);
  WiFi.setAutoReconnect(true);
  WiFi.begin(n.ssid.c_str(), n.password.c_str());
}

void loadNetwork() {
  // Keep trial connections out of the Wi-Fi driver's persistent storage.
  WiFi.persistent(false);
  pinStore.begin("vault-auth", false);
  storageReady = configStore.begin("vault-wifi", false);
  if (!storageReady || !configStore.isKey("profile")) return;
  JsonDocument saved;
  if (deserializeJson(saved, configStore.getString("profile"))) return;
  auto add = [](JsonVariantConst entry) {
    if (profileCount >= MAX_PROFILES || !entry["ssid"].is<const char*>() ||
        !entry["password"].is<const char*>() || !entry["url"].is<const char*>())
      return;
    profiles[profileCount++] = {entry["ssid"].as<String>(),
                                entry["password"].as<String>(),
                                entry["url"].as<String>()};
  };
  if (saved.is<JsonArray>())
    for (JsonVariantConst entry : saved.as<JsonArrayConst>()) add(entry);
  else
    add(saved.as<JsonVariantConst>());  // v1 profile
  network = profiles[0];
}

void rotateProfile() {
  if (!profileCount) return;
  activeProfile = (activeProfile + 1) % profileCount;
  network = profiles[activeProfile];
  joinNetwork(network);
}

String updateProfiles(const String& ssid, const Network* replacement) {
  Network next[MAX_PROFILES];
  int count = 0;
  if (replacement) next[count++] = *replacement;
  for (int i = 0; i < profileCount; i++) {
    if (profiles[i].ssid == ssid) continue;
    if (count == MAX_PROFILES) return "full";
    next[count++] = profiles[i];
  }
  JsonDocument data;
  JsonArray list = data.to<JsonArray>();
  for (int i = 0; i < count; i++) {
    JsonObject item = list.add<JsonObject>();
    item["ssid"] = next[i].ssid;
    item["password"] = next[i].password;
    item["url"] = next[i].url;
  }
  String json;
  serializeJson(data, json);
  if (!storageReady || data.overflowed() ||
      configStore.putString("profile", json) != json.length())
    return "storage_failed";
  activeProfile = 0;
  for (int i = 0; i < MAX_PROFILES; i++) {
    profiles[i] = next[i];
    if (!replacement && i < count && next[i].ssid == network.ssid)
      activeProfile = i;
  }
  profileCount = count;
  bool reconnect = !replacement && network.ssid == ssid;
  network = profiles[activeProfile];
  if (reconnect) joinNetwork(network);
  return replacement ? "saved" : "forgotten";
}

String hexBytes(const uint8_t* data, size_t count) {
  const char digits[] = "0123456789abcdef";
  String text;
  text.reserve(count * 2);
  for (size_t i = 0; i < count; i++) {
    text += digits[data[i] >> 4];
    text += digits[data[i] & 15];
  }
  return text;
}

String signWith(const char* key, const String& payload) {
  uint8_t proof[32];
  if (mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256),
                      (const uint8_t*)key, strlen(key),
                      (const uint8_t*)payload.c_str(), payload.length(),
                      proof) != 0)
    return "";
  return hexBytes(proof, 32);
}

String tag(const String& payload) {
  return signWith(PAIRING_KEY, payload);
}

String transportTag(const String& payload, bool cloud) {
  if (!cloud) return tag(payload);
  String key = tag("cloud-device-v1");
  if (key.length() != 64) return "";
  return signWith(key.c_str(), payload);
}

bool vercelHost(const String& host) {
  if (!host.endsWith(".vercel.app")) return false;
  int length = host.length() - 11;
  if (length < 1 || length > 63 || host[0]=='-' || host[length-1]=='-') return false;
  for (int i=0;i<length;i++) if (!isalnum(host[i]) && host[i]!='-') return false;
  return true;
}

bool cloudProfile() { return network.url.startsWith("https://"); }

bool beginVault(HTTPClient& http, WiFiClientSecure& tls, const String& url, const String& path) {
  if (!url.startsWith("https://")) return http.begin(url + path);
  if (!vercelHost(url.substring(8))) return false;
  // TLS validation needs real time after a cold boot.
  if (time(nullptr)<1735689600) {
    configTime(0,0,"time.google.com","pool.ntp.org");
    unsigned long start=millis();
    while(time(nullptr)<1735689600 && millis()-start<4500) delay(50);
    if(time(nullptr)<1735689600)return false;
  }
  tls.setCACert(TRUSTED_ROOTS);
  tls.setHandshakeTimeout(8);
  http.setConnectTimeout(8000);
  http.setTimeout(10000);
  return http.begin(tls,url+path);
}

// Keep TLS latency off the keypad loop. Copy only public endpoint and masked length.
struct KeyProgress {
  char url[84];
  uint8_t count;
  int64_t time;
};
QueueHandle_t progressQueue = nullptr;

int64_t progressTime() {
  struct timeval now;
  gettimeofday(&now, nullptr);
  return int64_t(now.tv_sec) * 1000 + now.tv_usec / 1000;
}

void progressWorker(void*) {
  KeyProgress msg;
  for (;;) {
    if (xQueueReceive(progressQueue, &msg, portMAX_DELAY) != pdTRUE) continue;
    if (WiFi.status() != WL_CONNECTED || progressTime() - msg.time > 8000) continue;
    WiFiClientSecure tls;
    HTTPClient http;
    if (!beginVault(http, tls, msg.url, "/api/hardware/event")) continue;
    http.setConnectTimeout(3500);
    http.setTimeout(3500);
    char payload[64];
    snprintf(payload, sizeof(payload), "{\"count\":%u,\"time\":%lld}", unsigned(msg.count), msg.time);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Vault-Signature", transportTag(String("progress:") + payload, true));
    http.POST(String(payload));
    http.end();
  }
}

void queueProgress(uint8_t count) {
  if (time(nullptr) < 1735689600) return;
  if (!progressQueue) {
    progressQueue = xQueueCreate(1, sizeof(KeyProgress));
    if (!progressQueue) return;
    if (xTaskCreate(progressWorker, "key-progress", 12288, nullptr, 1, nullptr) != pdPASS) {
      vQueueDelete(progressQueue);
      progressQueue = nullptr;
      return;
    }
  }
  KeyProgress msg = {};
  network.url.toCharArray(msg.url, sizeof(msg.url));
  msg.count = count;
  msg.time = progressTime();
  xQueueOverwrite(progressQueue, &msg);
}

bool verifyLocalPin(const String& pin) {
  String expected = pinStore.getString("pin", INITIAL_PIN_TAG);
  return expected.length() == 64 && tag("pin:" + pin) == expected;
}

bool probeServer(const String& url) {
  uint8_t random[16];
  esp_fill_random(random, sizeof(random));
  String challenge = hexBytes(random, sizeof(random));
  bool cloud = url.startsWith("https://");
  WiFiClientSecure tls;
  HTTPClient http;
  http.setConnectTimeout(3500);
  http.setTimeout(5000);
  if (!beginVault(http,tls,url,"/api/network/probe")) return false;
  const char* headers[] = {"X-Vault-Nonce"};
  http.collectHeaders(headers, 1);
  http.addHeader("X-Vault-Challenge", challenge);
  http.addHeader("X-Vault-Version", "2");
  if(cloud)http.addHeader("X-Vault-Device",transportTag("probe:"+challenge,true));
  int status = http.POST("{}");
  serverNonce = http.header("X-Vault-Nonce");
  String expected=transportTag("vault-setup:" + challenge + serverNonce,cloud);
  bool valid =
      status == 200 && serverNonce.length() == 32 && http.getSize() <= 64 &&
      expected.length()==64 && http.getString() == expected;
  http.end();
  return valid;
}

bool discover(String& url) {
  if (!mdnsReady) mdnsReady = MDNS.begin("triple-shield-esp32");
  if (!mdnsReady) return false;
  int count = MDNS.queryService("triple-vault", "tcp");
  for (int i = 0; i < count && i < 3; i++) {
    String candidate =
        "http://" + MDNS.IP(i).toString() + ":" + String(MDNS.port(i));
    if (probeServer(candidate)) {
      url = candidate;
      return true;
    }
  }
  return false;
}

int postDevice(const String& action, const String& payload) {
  static unsigned long lastDiscovery = 0;
  if (!probeServer(network.url)) {
    if (cloudProfile() || action != "heartbeat" ||
        (lastDiscovery && millis() - lastDiscovery < 30000))
      return -1;
    lastDiscovery = millis();
    if (!discover(network.url)) return -1;
    profiles[activeProfile].url = network.url;
  }
  WiFiClientSecure tls;
  HTTPClient http;
  http.setTimeout(3000);
  if (!beginVault(http,tls,network.url,"/api/hardware/" + action)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Vault-Nonce", serverNonce);
  http.addHeader("X-Vault-Signature",
                 transportTag(action + ":" + serverNonce + ":" + payload,cloudProfile()));
  int status = http.POST(payload);
  serverReply = status > 0 ? http.getString() : "";
  http.end();
  return status;
}

bool privateAddress(const String& text) {
  IPAddress ip;
  return ip.fromString(text) && ip.toString() == text &&
         (ip[0] == 10 || (ip[0] == 192 && ip[1] == 168) ||
          (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31));
}

String tryNetwork(JsonDocument& request, bool save) {
  String ssid = request["ssid"] | "";
  String password = request["password"] | "";
  String host = request["host"] | "";
  host.toLowerCase();
  bool cloud=vercelHost(host);
  int port = request["port"] | 0;
  if (!ssid.length() || ssid.length() > 32 ||
      (password.length() && password.length() < 8) || password.length() > 63 ||
      (cloud ? port!=443 : (host.length() && !privateAddress(host))) || port < 1 || port > 65535)
    return "invalid";
  Network trial = {ssid, password, "http://" + host + ":" + String(port)};
  if(cloud)trial.url="https://"+host;
  joinNetwork(trial);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) delay(100);
  String result = "wifi_failed";
  if (WiFi.status() == WL_CONNECTED && WiFi.SSID() == ssid) {
    result = "server_failed";
    if (host.length() ? probeServer(trial.url) : discover(trial.url)) {
      result = "tested";
      if (save) {
        result = updateProfiles(ssid, &trial);
        if (result == "saved") return result;
      }
    }
  }
  joinNetwork(network);
  return result;
}

String changePin(JsonDocument& request) {
  if (hotspot || !oledAvailable || locked) return "invalid";
  String current = request["current"] | "", next = request["next"] | "";
  if (current.length() != 4 || next.length() != 4 || next == current)
    return "invalid";
  for (int i = 0; i < 4; i++)
    if (!isDigit(next[i]) || !isDigit(current[i])) return "invalid";
  if (!verifyLocalPin(current)) {
    if (++wrongAttempts >= MAX_ATTEMPTS) {
      locked = true;
      lockStart = millis();
      configuring = false;
      showMessage("LOCKED", "Wait 30 seconds", "");
    }
    return "pin_failed";
  }
  showMessage("PIN change", "C: confirm change", "D: cancel");
  unsigned long start = millis();
  String result = "cancelled";
  while (millis() - start < 15000) {
    char key = keypad.getKey();
    if (key == 'D') break;
    if (key == 'C') {
      String verifier = tag("pin:" + next);
      result =
          verifier.length() == 64 && pinStore.putString("pin", verifier) == 64
              ? "changed"
              : "storage_failed";
      wrongAttempts = 0;
      break;
    }
    delay(5);
  }
  showMessage("USB setup", "D: return to vault", "");
  return result;
}

// Only the physical USB setup session may request a proof or file key.
void authorizeUsb(JsonDocument& input, JsonDocument& reply, bool login) {
  String nonce = input["nonce"] | "";
  reply["result"] = "cancelled";
  if (hotspot || locked || !oledAvailable || nonce.length() != 32) return;
  for (int i=0;i<32;i++) if (!isxdigit(nonce[i])) return;
  String pin;
  unsigned long start = millis();
  beep(85);
  showMessage(login ? "USB login" : "File key", login ? "PIN then #" : "C: release key", "D: cancel");
  while (millis() - start < 28000 && millis() - openedAt < SETUP_MS) {
    char key = keypad.getKey();
    if (key == 'D') break;
    if (!login && key == 'C') {
      reply["key"] = tag("file-v1:" + nonce);
      reply["result"] = "approved";
      break;
    }
    if (login && key) {
      if (key == '*') pin = "";
      if (isDigit(key) && pin.length() < 4) pin += key;
      if (key == '#' && pin.length() == 4) {
        bool ok = verifyLocalPin(pin);
        reply["verified"] = ok;
        reply["signature"] = transportTag("usb:" + nonce + (ok ? ":yes" : ":no"),input["cloud"]==true);
        reply["result"] = "signed";
        if (ok) wrongAttempts = 0;
        else if (++wrongAttempts >= MAX_ATTEMPTS) {
          locked = true;
          lockStart = millis();
          configuring = false;
          showMessage("LOCKED", "Wait 30 seconds", "");
          return;
        }
        break;
      }
      showMessage("USB login", "****" + (4 - pin.length()), "# submit / D cancel");
    }
    delay(5);
  }
  showMessage("USB setup", "D: return to vault", "");
}

String setupCommand(const String& line) {
  JsonDocument input, reply;
  if (line.length() > 1024 || deserializeJson(input, line))
    return "{\"result\":\"invalid\"}";
  String action = input["action"] | "";
  reply["device"] = "triple-shield/1";
  reply["id"] = input["id"] | 0;
  if (action == "status") {
    reply["result"] = lastResult;
  } else if (action == "login" || action == "fileKey") {
    authorizeUsb(input, reply, action == "login");
  } else if (action == "pin") {
    reply["result"] = changePin(input);
  } else if (action == "forget") {
    reply["result"] = updateProfiles(input["ssid"] | "", nullptr);
  } else if (action == "reconnect") {
    joinNetwork(network);
    reply["result"] = "reconnecting";
  } else if (action == "scan") {
    JsonArray networks = reply["networks"].to<JsonArray>();
    int count = WiFi.scanNetworks();
    for (int i = 0; i < count && i < 24; i++) {
      JsonObject item = networks.add<JsonObject>();
      item["ssid"] = WiFi.SSID(i);
      item["rssi"] = WiFi.RSSI(i);
    }
    WiFi.scanDelete();
    reply["result"] = count < 0 ? "scan_failed" : "scanned";
  } else if (action == "save" || action == "test") {
    lastResult = tryNetwork(input, action == "save");
    reply["result"] = lastResult;
  } else if (action == "restart" || action == "reset") {
    if (action == "reset" && (!storageReady || !configStore.clear()))
      reply["result"] = "storage_failed";
    else {
      reply["result"] = "restarting";
      rebootAt = millis() + 800;
    }
  } else
    reply["result"] = "invalid";
  reply["url"] = network.url;
  reply["version"] = "4.1";
  JsonArray names = reply["profiles"].to<JsonArray>();
  for (int i = 0; i < profileCount; i++) names.add(profiles[i].ssid);
  reply["ssid"] = network.ssid;
  reply["connected"] = WiFi.status() == WL_CONNECTED;
  if (WiFi.status() == WL_CONNECTED) {
    reply["ip"] = WiFi.localIP().toString();
    reply["rssi"] = WiFi.RSSI();
  }
  String response;
  serializeJson(reply, response);
  return response;
}

void startSetup(bool useHotspot) {
  if (useHotspot && !oledAvailable) return;
  serialLine = "";
  lastResult = "ready";
  openedAt = millis();
  configuring = true;
  hotspot = useHotspot;
  if (!hotspot) {
    showMessage("USB setup", "Ready for 5 minutes", "D: return to vault");
    return;
  }
  WiFi.mode(WIFI_AP_STA);
  uint8_t random[8];
  esp_fill_random(random, sizeof(random));
  String pass = hexBytes(random, sizeof(random));
  String name = "Vault-" + WiFi.macAddress().substring(12);
  name.replace(":", "");
  if (!WiFi.softAP(name.c_str(), pass.c_str(), 1, false, 1)) {
    WiFi.mode(WIFI_STA);
    configuring = hotspot = false;
    showEntry();
    return;
  }
  static bool routesReady = false;
  if (!routesReady) {
    portal.on("/", HTTP_GET, []() {
      if (portal.client().localIP() != WiFi.softAPIP() ||
          portal.hostHeader() != "192.168.4.1") {
        portal.send(403);
        return;
      }
      portal.sendHeader("Cache-Control", "no-store");
      portal.sendHeader("X-Frame-Options", "DENY");
      portal.send_P(200, "text/html; charset=utf-8", setupPage);
    });
    const char* headers[] = {"X-Vault-Setup"};
    portal.collectHeaders(headers, 1);
    portal.on("/configure", HTTP_POST, []() {
      if (portal.client().localIP() != WiFi.softAPIP() ||
          portal.hostHeader() != "192.168.4.1" ||
          portal.header("X-Vault-Setup") != "1") {
        portal.send(403);
        return;
      }
      portal.sendHeader("Cache-Control", "no-store");
      portal.send(200, "application/json", setupCommand(portal.arg("plain")));
    });
    routesReady = true;
  }
  portal.begin();
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println(name);
  display.println("Hotspot password:");
  display.println(pass);
  display.println();
  display.println("http://192.168.4.1");
  display.println("D: exit / 5 min");
  display.display();
}

bool serviceSetup() {
  if (!configuring) {
    while (Serial.available()) Serial.read();
    return false;
  }
  if (rebootAt) {
    if ((int32_t)(millis() - rebootAt) >= 0) ESP.restart();
    return true;
  }
  if (keypad.getKey() == 'D' || millis() - openedAt >= SETUP_MS) {
    if (hotspot) {
      portal.stop();
      WiFi.softAPdisconnect(true);
      WiFi.mode(WIFI_STA);
    }
    configuring = hotspot = false;
    serialLine = "";
    showEntry();
    return true;
  }
  if (hotspot)
    portal.handleClient();
  else
    while (Serial.available()) {
      char c = Serial.read();
      if (c == '\n') {
        if (serialLine.startsWith("VAULT1 "))
          Serial.println("VAULT1 " + setupCommand(serialLine.substring(7)));
        serialLine = "";
      } else if (serialLine.length() < 1032)
        serialLine += c;
    }
  delay(2);
  return true;
}
