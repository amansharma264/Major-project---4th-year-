#pragma once
const char setupPage[] PROGMEM = R"HTML(<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Triple Shield · Wi-Fi setup</title>
<style>
*{box-sizing:border-box}body{background:#0b1017;color:#f3f6fb;font:16px/1.5 system-ui;margin:24px auto;padding:0 18px;max-width:460px}
h1{font-size:24px}p,small{color:#adbacb}fieldset{border:0;padding:0;margin:0;min-width:0}
button,input,select{background:#141e29;color:inherit;border:1px solid #46586d;border-radius:8px;width:100%;padding:11px;margin:5px 0 12px;font:inherit}
button{cursor:pointer}button[value=save]{background:#3266d2}output{display:block;color:#59e3ba;overflow-wrap:anywhere;margin:10px 0}button:disabled,fieldset:disabled{opacity:.6}
output{position:sticky;top:0;background:#0b1017;padding:10px 0;z-index:1}
</style><h1>Triple Shield · Wi-Fi setup</h1>
<p>Stay connected to this hotspot. Press D on the keypad when finished. Setup closes after five minutes.</p>
<output id="status" aria-live="polite"></output><small id="info"></small>
<form method="post" autocomplete="off"><fieldset>
<button type="button" id="scan">Scan nearby networks</button>
<select aria-label="Nearby networks" hidden></select>
<label>Wi-Fi name (2.4 GHz)<input name="ssid" required maxlength="32"></label>
<label>Wi-Fi password (blank for open networks)<input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="63"></label>
<label>LAN IPv4 or project.vercel.app<input name="host" placeholder="Blank for LAN discovery" oninput="if(this.value.endsWith('.vercel.app'))this.form.elements.port.value=443"></label>
<label>Port (443 for Vercel HTTPS)<input type="number" name="port" min="1" max="65535" required value="3000"></label>
<button value="test">Test without saving</button><button value="save">Save &amp; connect</button>
<button type="button" id="refresh">Refresh status</button>
<details><summary>Saved networks</summary><div id="profiles"></div><button type="button" id="reconnect">Reconnect now</button></details>
<details><summary>Device controls</summary><button type="button" id="restart">Restart device</button>
<button type="button" id="reset">Forget saved Wi-Fi and server</button></details>
</fieldset></form>
<script>
const form=document.querySelector('form'),fields=form.elements,networks=document.querySelector('select');
const messages={ready:'Setup ready.',saved:'Saved. Press D to resume the vault.',tested:'Connection verified. Previous settings restored. Choose Save to apply.',
invalid:'Check the network, password, private IPv4 and port.',wifi_failed:'Could not join Wi-Fi. Check credentials.',server_failed:'Vault server not verified. Check the address, port and token.',
storage_failed:'Device storage error.',scanned:'Scan complete.',scan_failed:'Scan failed. Try again.',restarting:'Restarting…'};
Object.assign(messages,{forgotten:'Network removed.',full:'Five profiles saved. Forget one first.',reconnecting:'Reconnecting. Refresh status shortly.'});
async function run(action,initial=false,ssid){
 const body={action};
 if(action==='forget')body.ssid=ssid;
 if(action==='save'||action==='test'){
   Object.assign(body,Object.fromEntries(new FormData(form)));body.port=Number(body.port);
 }
 document.querySelector('fieldset').disabled=true;
 const status=document.querySelector('output');status.textContent='Working…';
 try{
  const r=await fetch('/configure',{method:'POST',headers:{'Content-Type':'application/json','X-Vault-Setup':'1'},body:JSON.stringify(body)});
  const data=await r.json();
  status.textContent=messages[data.result]||'Unexpected response.';
  document.querySelector('#info').textContent=data.connected?`${data.ssid} · ${data.ip} · ${data.rssi} dBm`:'Wi-Fi disconnected';
  if(initial && data.url){const url=new URL(data.url);fields.ssid.value=data.ssid;fields.host.value=url.hostname;fields.port.value=url.port||(url.protocol==='https:'?443:80)}
  if(data.networks){
    networks.replaceChildren(new Option('Select network…',''));
    for(const n of data.networks)if(n.ssid)networks.add(new Option(`${n.ssid} (${n.rssi} dBm)`,n.ssid));
    networks.hidden=false;
  }
  if(data.result==='saved')fields.password.value='';
  const list=document.querySelector('#profiles');
  list.replaceChildren();
  for(const name of data.profiles||[]){
    const button=document.createElement('button');
    button.type='button';button.textContent=`Forget ${name}`;
    button.onclick=()=>{if(confirm(`Forget ${name}?`))run('forget',false,name)};
    list.append(button);
  }
 }catch{status.textContent='Reconnect to the Vault hotspot and refresh status. The Wi-Fi channel may have changed.'}
 finally{document.querySelector('fieldset').disabled=false}
}
networks.onchange=()=>{fields.ssid.value=networks.value;fields.password.value=''};
form.onsubmit=e=>{e.preventDefault();run(e.submitter?.value||'test')};
document.querySelector('#scan').onclick=()=>run('scan');
document.querySelector('#refresh').onclick=()=>run('status');
document.querySelector('#reconnect').onclick=()=>run('reconnect');
for(const action of ['restart','reset'])document.getElementById(action).onclick=()=>{
 if(confirm(action==='reset'?'Erase saved network settings and restart?':'Restart the device?'))run(action)
};
run('status',true);
</script></html>)HTML";
