#pragma once
#include <ArduinoJson.h>
#include <Preferences.h>
#include <WebServer.h>
#include <mbedtls/md.h>

#include "SetupPage.h"

struct Network {
  String ssid, password, url;
};
Network network;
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
  storageReady = configStore.begin("vault-wifi", false);
  if (!storageReady || !configStore.isKey("profile")) return;
  JsonDocument saved;
  if (deserializeJson(saved, configStore.getString("profile"))) return;
  if (!saved["ssid"].is<const char*>() || !saved["password"].is<const char*>() ||
      !saved["url"].is<const char*>()) return;
  network = {saved["ssid"].as<String>(), saved["password"].as<String>(),
             saved["url"].as<String>()};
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

bool probeServer(const String& url) {
  uint8_t random[16], proof[32];
  esp_fill_random(random, sizeof(random));
  String challenge = hexBytes(random, sizeof(random));
  String payload = "vault-setup:" + challenge;
  if (mbedtls_md_hmac(
          mbedtls_md_info_from_type(MBEDTLS_MD_SHA256),
          (const uint8_t*)ESP32_DEVICE_TOKEN, strlen(ESP32_DEVICE_TOKEN),
          (const uint8_t*)payload.c_str(), payload.length(), proof) != 0)
    return false;
  HTTPClient http;
  http.setConnectTimeout(3500);
  http.setTimeout(5000);
  if (!http.begin(url + "/api/network/probe")) return false;
  http.addHeader("X-Vault-Challenge", challenge);
  bool valid = http.POST("{}") == 200 && http.getSize() <= 64 &&
               http.getString() == hexBytes(proof, 32);
  http.end();
  return valid;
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
  int port = request["port"] | 0;
  if (!ssid.length() || ssid.length() > 32 ||
      (password.length() && password.length() < 8) || password.length() > 63 ||
      !privateAddress(host) || port < 1 || port > 65535)
    return "invalid";
  Network trial = {ssid, password, "http://" + host + ":" + String(port)};
  joinNetwork(trial);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) delay(100);
  String result = "wifi_failed";
  if (WiFi.status() == WL_CONNECTED && WiFi.SSID() == ssid) {
    result = "server_failed";
    if (probeServer(trial.url)) {
      result = "tested";
      if (save) {
        JsonDocument data;
        data["ssid"] = ssid;
        data["password"] = password;
        data["url"] = trial.url;
        String json;
        serializeJson(data, json);
        // A single NVS value ensures a failed update never mixes two profiles.
        if (!storageReady ||
            configStore.putString("profile", json) != json.length())
          result = "storage_failed";
        else {
          network = trial;
          return "saved";
        }
      }
    }
  }
  joinNetwork(network);
  return result;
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
