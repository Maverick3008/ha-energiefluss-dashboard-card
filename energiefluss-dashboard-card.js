// Home Assistant Lovelace module. No external assets or dependencies.
const TAG = "energiefluss-dashboard-card";
const fmt = (value, digits = 0) => Number.isFinite(value)
  ? value.toLocaleString("de-DE", {maximumFractionDigits: digits, minimumFractionDigits: digits}) : "–";
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const colors = ["#b8c4d3","#51acff","#f7af54","#b68bff","#65e0ea","#f684ba","#a9d764","#4ee0b2","#ff8566","#ffd65b","#f35c72","#80dfff","#d4a373","#58b89b","#ffeaa5","#cb9fda","#67da77","#8591ff","#97bcd5"];
function number(h, id) {
  const raw = h.states[id]?.state;
  return raw != null && raw.trim() !== "" && Number.isFinite(Number(raw)) ? Number(raw) : null;
}
function watts(h,id) {
  const value = number(h,id), unit = h.states[id]?.attributes.unit_of_measurement;
  const scale = {W:1,kW:1000,MW:1e6,mW:0.001}[unit];
  return value == null || scale == null ? null : value * scale;
}
function live(h, s) {
  if (s.stat_rate) return watts(h,s.stat_rate);
  if (s.stat_rate_inverted) {
    const v=watts(h,s.stat_rate_inverted);
    return v==null ? null : -v;
  }
  if (!s.stat_rate_from && !s.stat_rate_to) return null;
  const a=s.stat_rate_from?watts(h,s.stat_rate_from):0, b=s.stat_rate_to?watts(h,s.stat_rate_to):0;
  return a==null || b==null ? null : a-b;
}
function sum(values) {
  return values.some(v=>v==null || !Number.isFinite(v)) ? null : values.reduce((a,b)=>a+b,0);
}
// Locate the start of the HA calendar day even when browser and HA time zones differ.
function midnight(now, zone) {
  const f=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
  const today=f.format(now);
  let lo=now-27*3600000, hi=now;
  while(hi-lo>1) { const mid=Math.floor((lo+hi)/2); if(f.format(mid)===today)hi=mid;else lo=mid; }
  return hi;
}
function change(stats,id) {
  if(!id) return 0;
  const rows=stats[id];
  return rows?.length ? sum(rows.map(r=>r.change)) : null;
}
function caption(name) {
  const words=name.replace(/Getränkekühlschrank/g,"Getränke- kühlschrank").split(/\s+/);
  const lines=[""];
  for(const w of words){const i=lines.length-1;if(lines[i] && (lines[i]+" "+w).length>14)lines.push(w);else lines[i]+=(lines[i]?" ":"")+w;}
  return lines;
}
const thresholdFields = [
  { key: "threshold", label: "Mindestleistung (W)", fallback: 5, step: "any" },
  { key: "threshold_kwh", label: "Mindestverbrauch heute (kWh)", fallback: 0.10, step: "any" }
];

function carGraphic(image) {
  // The built-in estate-car icon also covers missing or unreachable photos.
  const icon='<g class="car-icon"><path d="M-55 -6 L-48 -18 Q-45 -23 -38 -24 L1 -24 Q10 -24 25 -12 L47 -8 Q54 -7 55 0 L54 6 H-55 Z" fill="currentColor"/><path d="M-39 -21 H-21 V-12 H-45 Z M-18 -21 H0 Q6 -21 19 -12 H-18 Z" fill="var(--card-background-color,#222)"/><g fill="#252b31" stroke="#a6b0bc" stroke-width="2"><ellipse cx="-34" cy="5" rx="8" ry="8"/><ellipse cx="34" cy="5" rx="8" ry="8"/></g></g>';
  if (!image) return icon;
  return '<image class="vehicle-photo" href="'+escape(image)+'" x="-58" y="-44" width="116" height="63" preserveAspectRatio="xMidYMax meet"/>' + icon;
}

class EnergyFlowEditor extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({mode: "open"});
    root.innerHTML = `<style>
      :host { display: grid; gap: 16px; padding: 8px 0; }
      label { display: grid; gap: 5px; color: var(--primary-text-color); }
      input,select { padding: 10px; font: inherit; color: inherit; background: var(--card-background-color);
        border: 1px solid var(--divider-color); border-radius: 6px; }
    </style>` + thresholdFields.map(({key, label, step}) =>
      `<label>${label}<input name="${key}" type="number" min="0" step="${step}"></label>`
    ).join("") + `<ha-form id="vehicle"></ha-form><label>Verbraucher suchen<input type="search" id="device-search" placeholder="Name oder Sensor-ID"></label><label>Verbraucher anpassen<select id="device"></select></label><ha-form id="device-options"></ha-form>`;
    this.device="";
    this.vehicle=root.querySelector("#vehicle");
    this.options=root.querySelector("#device-options");
    this.vehicle.computeLabel=this.options.computeLabel=field=>field.label;
    this.options.schema=[
      {name:"icon",label:"Gerätesymbol",selector:{icon:{}}},
      {name:"power",label:"Abweichender Leistungssensor",selector:{entity:{filter:{domain:"sensor"}}}}
    ];
    root.querySelector("#device-search").addEventListener("input",()=>this.refreshDeviceList());
    root.querySelector("#device").addEventListener("change",e=>{
      this.device=e.target.value;
      this.refreshOptions();
    });
    this.vehicle.addEventListener("value-changed",e=>{
      if(!this.config)return;
      const config={...this.config};
      for(const {name} of this.vehicle.schema){
        if(e.detail.value[name])config[name]=e.detail.value[name];else delete config[name];
      }
      this.publish(config);
    });
    this.options.addEventListener("value-changed",e=>{
      if(!this.device || this.options.hidden)return;
      const config={...this.config};
      for(const [key,field] of [["device_icons","icon"],["power_overrides","power"]]){
        const map={...config[key]};
        if(e.detail.value[field])map[this.device]=e.detail.value[field];else delete map[this.device];
        if(Object.keys(map).length)config[key]=map;else delete config[key];
      }
      this.publish(config);
    });
    root.addEventListener("change", ({target}) => {
      if (!this.config || target.type!=="number" || !target.name || !target.validity.valid) return;
      const config = {...this.config};
      if (target.value === "") delete config[target.name];
      else config[target.name] = target.type==="number"?target.valueAsNumber:target.value.trim();
      this.publish(config);
    });
  }

  publish(config) {
    this.config=config;
    this.dispatchEvent(new CustomEvent("config-changed",{detail:{config},bubbles:true,composed:true}));
  }

  set hass(h) {
    if(!h)return;
    this.vehicle.hass=this.options.hass=h;
    if(this.connection===h.connection && this.loaded)return;
    this.connection=h.connection;
    this.loaded=true;
    h.callWS({type:"energy/get_prefs"}).then(p=>{
      this.meters=p.device_consumption??[];
      this.refreshMeters();
    }).catch(()=>{this.loaded=false;});
  }

  refreshMeters() {
    const list=(this.meters||[]).map(d=>({value:d.stat_consumption,label:d.name||this.vehicle.hass?.states[d.stat_consumption]?.attributes.friendly_name||d.stat_consumption}));
    this.meterList=list;
    this.refreshDeviceList();
    this.vehicle.schema=[
      {name:"vehicle_meter",label:"Fahrzeug-Verbraucher",selector:{select:{options:list,mode:"dropdown"}}},
      {name:"vehicle_image",label:"Fahrzeugbild (optional)",selector:{text:{}}},
      {name:"vehicle_soc",label:"Ladestand-Sensor (optional)",selector:{entity:{filter:{domain:"sensor",unit_of_measurement:"%"}}}}
    ];
    this.vehicle.data=Object.fromEntries(this.vehicle.schema.map(({name})=>[name,this.config?.[name]||""]));
    this.refreshOptions();
  }

  refreshDeviceList() {
    const select=this.shadowRoot.querySelector("#device");
    const query=this.shadowRoot.querySelector("#device-search").value.trim().toLowerCase();
    const matches=(this.meterList||[]).filter(d=>(d.label+" "+d.value).toLowerCase().includes(query));
    select.replaceChildren(new Option(matches.length?"Verbraucher auswählen":"Keine passenden Verbraucher",""),
      ...matches.map(d=>new Option(d.label+" · "+d.value,d.value)));
    if(!matches.some(d=>d.value===this.device))this.device="";
    select.value=this.device;
    this.refreshOptions();
  }

  refreshOptions() {
    this.options.hidden=!this.meters?.some(d=>d.stat_consumption===this.device);
    this.options.style.display=this.options.hidden?"none":"block";
    this.options.data={icon:this.config?.device_icons?.[this.device]||"",power:this.config?.power_overrides?.[this.device]||""};
  }

  setConfig(config) {
    this.config=config;
    this.refreshMeters();
    for (const {key, fallback} of thresholdFields) {
      const input = this.shadowRoot.querySelector(`[name="${key}"]`);
      const value = config[key] ?? "";
      input.placeholder = String(fallback);
      if (input.value !== String(value)) input.value = value;
    }
  }
}

if (!customElements.get(TAG + "-editor")) customElements.define(TAG + "-editor", EnergyFlowEditor);

// Separate incoming and outgoing energy: netting daily meters would hide charging/export.
function mixParts(inputs, sinks, house) {
  if(!(house>0) || [...inputs,...sinks].some(v=>!Number.isFinite(v)||v<0))return null;
  const total=sum(inputs),out=sum(sinks);
  if(!total || Math.abs(total-out-house)>Math.max(0.001,house*0.02))return null;
  return {parts:inputs.map(v=>100*v/total),estimated:out>0 && inputs.filter(v=>v>0).length>1};
}

function liveHouseMix(source, used) {
  const keys=["grid","solar","battery"];
  const valid=source.length && source.every(s=>Number.isFinite(s.w));
  return valid?mixParts(keys.map(k=>sum(source.filter(s=>s.type===k).map(s=>Math.max(0,s.w)))),
    source.map(s=>Math.max(0,-s.w)),used):null;
}

// Allocate only the supply that reached the house in each recorder interval.
function dailyHouseMix(stats, groups, used) {
  if (!(used > 0)) return null;
  const buckets = new Map();
  const meterCount = groups.flat().filter(Boolean).length;
  for (const [index, ids] of groups.entries()) {
    for (const id of ids.filter(Boolean)) {
      const rows = stats[id];
      if (!rows?.length) return null;
      for (const {start, change} of rows) {
        if (start == null || !Number.isFinite(change) || change < 0) return null;
        const bucket = buckets.get(start) ?? {energy: [0, 0, 0, 0, 0], count: 0};
        bucket.energy[index] += change;
        bucket.count++;
        buckets.set(start, bucket);
      }
    }
  }
  const supplied = [0, 0, 0];
  let estimated = false;
  for (const {energy, count} of buckets.values()) {
    if (count !== meterCount) return null;
    const inputs = energy.slice(0, 3);
    const incoming = sum(inputs);
    const outgoing = energy[3] + energy[4];
    const house = incoming - outgoing;
    if (house < -0.001) return null;
    if (house <= 0) continue;
    inputs.forEach((value, i) => { supplied[i] += house * value / incoming; });
    if (outgoing > 0 && inputs.filter(v => v > 0).length > 1) estimated = true;
  }
  const mix = mixParts(supplied, [], used);
  return mix && {...mix, estimated};
}

function houseMix(mix, daily, hues, measurement) {
  const keys=["grid","solar","battery"], names=["Netz","PV","Batterie"];
  const parts=mix?.parts;
  const label=(daily?"Tagesmix":"Live-Mix")+(mix?.estimated?" ≈":"");
  let offset=0;
  const rowsData=keys.map((key,i)=>({color:hues[key],name:names[i],p:parts?.[i]}));
  const positive=rowsData.filter(row=>row.p>0);
  const ring=positive.map(({color,p})=>{
    const arc='<circle r="52" pathLength="100" transform="rotate(-90)" style="fill:none;stroke-width:6" stroke="'+color+'" stroke-dasharray="'+p+' '+(100-p)+'" stroke-dashoffset="'+(-offset)+'"/>';
    offset+=p;
    return arc;
  }).join("");
  const rows=rowsData.map(({color,name,p},i)=>'<text y="'+(14+i*11)+'" style="fill:'+color+';font-weight:750;font-size:10px">'+name+' '+(Number.isFinite(p)?fmt(p)+' %':'–')+'</text>').join("");
  return ring+'<text y="-27" font-size="10">Hausverbrauch</text><text y="-12" font-size="14" font-weight="bold">'+measurement+'</text><text y="1" font-size="9">'+label+'</text>'+rows;
}

function historyChart(rows,start,end,defaultUnit) {
  const scales={W:1,kW:1000,MW:1e6,mW:.001};
  const points=rows.map(row=>{
    const t=Date.parse(row.last_changed);
    const raw=String(row.state??"").trim();
    const w=raw===""?NaN:Number(raw)*scales[row.attributes?.unit_of_measurement??defaultUnit];
    return {t:Math.max(start,t),w};
  }).filter(p=>Number.isFinite(p.t)&&p.t<=end).sort((a,b)=>a.t-b.t);
  const valid=points.filter(p=>Number.isFinite(p.w));
  if (!valid.length) return "Keine Leistungsdaten in diesem Zeitraum.";
  const low=valid.reduce((v,p)=>Math.min(v,p.w),0);
  const high=valid.reduce((v,p)=>Math.max(v,p.w),0);
  const x=t=>(4+392*(t-start)/(end-start)).toFixed(2);
  const y=w=>(62-58*(w-low)/(high-low||1)).toFixed(2);
  const path=points.map((p,i)=>Number.isFinite(p.w)?
    'M'+x(p.t)+' '+y(p.w)+'H'+x(points[i+1]?.t??end)+
    (Number.isFinite(points[i+1]?.w)?'V'+y(points[i+1].w):''):'').join('');
  return '<svg class="history-chart" viewBox="0 0 400 66" role="img" aria-label="Leistungsverlauf in Watt"><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="2"/></svg><small>−30 min · bis zum Öffnen · Spitze '+fmt(high)+' W</small>';
}

class EnergyFlowDashboard extends HTMLElement {
  constructor(){
    super(); this.attachShadow({mode:"open"}); this.next=0; this.rendered="";
    this.shadowRoot.addEventListener("error", e=>{
      if(e.target.matches?.(".vehicle-photo")) e.target.remove();
    },true);
    this.shadowRoot.addEventListener("click", e=>{
      const action=e.target.closest("[data-action]")?.dataset.action;
      if(action==="close"){this.history=null;this.paint();return;}
      if(action==="details" && this.history){
        this.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:this.history.detail},bubbles:true,composed:true}));return;
      }
      if(action==="share"){this.showShare=!this.showShare;this.paint();return;}
      const device=e.target.closest("[data-power]");
      if(device){this.openHistory(device.dataset.power,device.dataset.name,device.dataset.entity);return;}
      const mode=e.target.closest("button[data-mode]")?.dataset.mode;
      if(mode) {
        this.daily=mode==="daily";this.history=null;
        this.paint();
        this.shadowRoot.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
        return;
      }
      const id=e.target.closest("[data-entity]")?.dataset.entity;
      if(id && this.h?.states[id])this.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:id},bubbles:true,composed:true}));
    });
  }
  async openHistory(id,name,detail){
    const pane={name,detail,body:"Verlauf wird geladen …"};
    this.history=pane;this.paint();
    const end=Date.now(),start=end-30*60000;
    try{
      const query=new URLSearchParams({filter_entity_id:id,end_time:new Date(end).toISOString()});
      const result=await this.h.callApi("GET","history/period/"+new Date(start).toISOString()+"?"+query);
      pane.body=historyChart(result[0]??[],start,end,this.h.states[id]?.attributes.unit_of_measurement);
    }catch{pane.body="Leistungsverlauf nicht verfügbar.";}
    if(this.history===pane)this.paint();
  }
  setConfig(config){this.cfg=config;this.rendered="";this.paint();}
  static async getConfigElement(){
    if(!customElements.get("ha-form")){
      const helpers=await window.loadCardHelpers();
      const button=await helpers.createCardElement({type:"button",entity:"sun.sun"});
      await button.constructor.getConfigElement();
    }
    return document.createElement(TAG + "-editor");
  }
  static getStubConfig(){return {threshold:5, threshold_kwh:0.10};}
  getCardSize(){return 8;}
  set hass(h){this.h=h;this.tick();}
  connectedCallback(){this.next=0;this.timer=setInterval(()=>this.tick(),15000);this.tick();}
  disconnectedCallback(){this.diagramObserver?.disconnect();clearInterval(this.timer);cancelAnimationFrame(this.frame);this.frame=0;}
  observeDiagram(){
    this.diagramObserver?.disconnect();
    const frame=this.shadowRoot.querySelector(".flow-frame");
    const icons=frame.querySelectorAll(".device-icons ha-icon");
    if(!icons.length)return;
    const svg=frame.querySelector("svg");
    const position=()=>{
      const box=svg.viewBox.baseVal;
      const w=svg.clientWidth,h=svg.clientHeight;
      const scale=Math.min(w/box.width,h/box.height);
      for(const icon of icons){
        icon.style.left=((w-box.width*scale)/2+Number(icon.dataset.x)*scale)+"px";
        icon.style.top=((h-box.height*scale)/2+Number(icon.dataset.y)*scale)+"px";
        icon.style.setProperty("--mdc-icon-size",18*scale+"px");
        icon.style.visibility="visible";
      }
    };
    position();
    this.diagramObserver=new ResizeObserver(position);
    this.diagramObserver.observe(svg);
  }
  tick(){
    if(!this.h || !this.cfg || !this.isConnected)return;
    if(Date.now()>=this.next && !this.busy)this.refresh();
    if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.paint();});
  }
  async refresh(){
    this.busy=true;
    const h=this.h,now=Date.now(),start=midnight(now,h.config.time_zone);
    if(this.day!==start){this.totals=null;this.dailyEnergy={};this.day=start;}
    try{
      const [pref,info]=await Promise.all([h.callWS({type:"energy/get_prefs"}),h.callWS({type:"energy/info"})]);
      this.pref=pref;
      const grid=pref.energy_sources.filter(s=>s.type==="grid");
      const solar=pref.energy_sources.filter(s=>s.type==="solar"), bat=pref.energy_sources.filter(s=>s.type==="battery");
      const home=pref.energy_sources.filter(s=>s.type==="home");
      const from=grid.map(s=>s.stat_energy_from).filter(Boolean),to=grid.map(s=>s.stat_energy_to).filter(Boolean);
      const pv=solar.map(s=>s.stat_energy_from),dis=bat.map(s=>s.stat_energy_from),ch=bat.map(s=>s.stat_energy_to);
      const costs=grid.filter(s=>s.stat_energy_from).map(s=>s.stat_cost || info.cost_sensors?.[s.stat_energy_from]);
      const gains=grid.filter(s=>s.stat_energy_to).map(s=>s.stat_compensation || info.cost_sensors?.[s.stat_energy_to]);
      const meters=pref.device_consumption.map(device=>device.stat_consumption).filter(Boolean);
      const ids=[...new Set([...meters,...from,...to,...pv,...dis,...ch,...home.map(s=>s.stat_energy_to),...costs,...gains].filter(Boolean))];
      const stats=ids.length?await h.callWS({type:"recorder/statistics_during_period",start_time:new Date(start).toISOString(),end_time:new Date(now).toISOString(),statistic_ids:ids,period:"5minute",types:["change"],units:{energy:"kWh"}}):{};
      this.dailyEnergy=Object.fromEntries(ids.map(id=>[id,change(stats,id)]));
      const total=arr=>sum(arr.map(id=>id?change(stats,id):null));
      const minus=arr=>arr.map(v=>v==null?null:-v);
      const used=home.length?total(home.map(s=>s.stat_energy_to)):sum([total(from),total(pv),total(dis),...minus([total(to),total(ch)])]);
      const importCost=costs.length && costs.every(Boolean)?total(costs):null;
      const exportRevenue=gains.every(Boolean)?total(gains):null;
      const cost=sum([importCost,...minus([exportRevenue])]);
      const adjustment=grid.reduce((v,g)=>v+Number(g.cost_adjustment_day||0),0);
      const imported=total(from);
      const averagePrice=imported>0 && importCost!=null?(importCost+adjustment)/imported:null;
      const mix=dailyHouseMix(stats,[from,pv,dis,to,ch],used);
      this.totals={mix,used,imported,averagePrice,exported:total(to),solar:total(pv),charged:total(ch),discharged:total(dis),cost:cost==null?null:cost+adjustment};
      this.error="";this.next=now+60000;
    }catch(e){this.error=String(e?.message||e);this.next=now+20000;}
    finally{this.busy=false;this.paint();}
  }
  paint(){
    if(!this.h || !this.cfg || !this.isConnected)return;
    const h=this.h,c=this.cfg;
    if(!this.pref){this.shadowRoot.innerHTML="<ha-card style='padding:18px'>"+escape(this.error||"Energiedaten werden geladen …")+"</ha-card>";return;}
    const sources=this.pref.energy_sources, kinds=["battery","grid","solar"];
    const labels={battery:"Batterie",grid:"Stromnetz",solar:"PV"}, hues={battery:"#52d4ac",grid:"#7abaff",solar:"#ffd265"};
    const source=kinds.flatMap(type=>sources.filter(s=>s.type===type).map(s=>{
      const entity=s.stat_rate||s.stat_rate_inverted||s.stat_rate_from||s.stat_rate_to;
      const socId=c.battery_soc?.[s.stat_energy_from]||s.stat_soc;
      const energy = this.dailyEnergy?.[s.stat_energy_from];
      const outgoing = this.dailyEnergy?.[s.stat_energy_to];
      const flows = type === "solar" ? null : [
        s.stat_energy_from && [type === "grid" ? "Bezug" : "Entladen", energy],
        s.stat_energy_to && [type === "grid" ? "Export" : "Laden", outgoing]
      ].filter(Boolean);
      return {type,energy,flows,name:c.names?.[s.stat_energy_from]||((type==="battery"||type==="solar")&&sources.filter(v=>v.type===type).length===1?labels[type]:s.name||labels[type]),entity,w:live(h,s),color:hues[type],soc:type==="battery"?number(h,socId):null};
    }));
    const allDevices=this.pref.device_consumption.map((d,i)=>{
      const entity=c.power_overrides?.[d.stat_consumption]||d.stat_rate, state=h.states[d.stat_consumption];
      const name=d.name||state?.attributes.friendly_name?.replace(/\s+(Energie|Energy)$/i,"")||d.stat_consumption;
      return {power:entity,meter:d.stat_consumption,parent:d.included_in_stat,entity:this.daily?d.stat_consumption:entity,energy:this.dailyEnergy?.[d.stat_consumption]??null,w:watts(h,entity),name:name==="Aifryer"?"Airfryer":name,color:c.colors?.[d.stat_consumption]||colors[i%colors.length]};
    });
    this.lastPower??=new Map();
    const now=performance.now();
    for(const device of allDevices){
      const previous=this.lastPower.get(device.meter);
      const w=device.w;
      let until=previous?.until??0;
      if(!this.daily && Number.isFinite(previous?.w) && w>=500 && previous.w<100 && w-previous.w>=500)until=now+1200;
      this.lastPower.set(device.meter,{w,until});
      device.flash=!this.daily && until>now?(until-now)/1200:0;
    }
    const devices=allDevices.filter(d=>this.daily
      ? d.energy==null || d.energy>=Number(c.threshold_kwh??0.10)
      : d.w==null || Math.abs(d.w)>=Number(c.threshold??5))
      .sort((a,b)=>{
        const value=d=>this.daily?d.energy:d.w==null?null:Math.abs(d.w);
        const av=value(a),bv=value(b);
        if(!Number.isFinite(av))return Number.isFinite(bv)?1:0;
        if(!Number.isFinite(bv))return -1;
        return bv-av;
      });
    const homeSource=sources.filter(s=>s.type==="home" && (s.stat_rate||s.stat_rate_inverted||s.stat_rate_from||s.stat_rate_to));
    const used=sum(homeSource.length?homeSource.map(s=>live(h,s)):source.map(s=>s.w));
    const meters=new Set(allDevices.map(d=>d.meter));
    const topLevel=allDevices.filter(d=>!meters.has(d.parent) || !d.parent);
    const residual=(house,key)=>{
      const measured=sum(topLevel.map(d=>d[key]));
      return house==null || measured==null ? null : Math.max(0,house-measured);
    };
    const remainder={name:"Nicht erfasst",w:residual(used,"w"),energy:residual(this.totals?.used,"energy"),color:"#9099a3"};
    const cols=Math.max(3,Math.min(7,devices.length),source.length),width=cols*124+20,cx=width/2;
    const lines=[],nodes=[],icons=[];const homeY=216,sourceY=66;
    const activeFlows=[];
    const route=(key,x,y,tx,ty,color,power,energy)=>{
      const mid=(y+ty)/2, d="M"+x+" "+y+" C"+x+" "+mid+" "+tx+" "+mid+" "+tx+" "+ty;
      let thickness="";
      if(this.daily && energy!==undefined){
        const house=this.totals?.used;
        const share=house>0 && Number.isFinite(energy)?Math.max(0,Math.min(1,energy/house)):0;
        thickness=' style="stroke-width:'+(2+5*Math.sqrt(share)).toFixed(2)+'"';
      }
      lines.push('<path class="wire"'+thickness+' stroke="'+color+'" d="'+d+'"/>');
      if(!this.daily && used>0 && Math.abs(power)>=1){
        const share=Math.min(1,Math.max(0.05,Math.abs(power)/used));
        const duration=Number((1.5/share).toFixed(2));
        activeFlows.push({key,duration});
        lines.push('<path style="animation-duration:'+duration+'s" class="dots" stroke="'+color+'" d="'+d+'"/>');
      }
    };
    const node=(n,x,y)=>{
      const icon=n.meter && n.meter!==c.vehicle_meter && c.device_icons?.[n.meter];
      if(icon)icons.push('<ha-icon aria-hidden="true" data-x="'+x+'" data-y="'+(y-31)+'" icon="'+escape(icon)+'"></ha-icon>');
      const words=caption(n.name),text=words.map((w,i)=>'<text x="0" y="'+(-7-(words.length-1)*7+i*14)+'" font-size="'+Math.min(13,Math.floor(160/Math.max(1,w.length)))+'">'+escape(w)+'</text>').join("");
      // Home Assistant normalizes battery discharge as a positive supply.
      // Show battery power from the battery's perspective: discharge is negative.
      const displayWatts=n.type==="battery" && n.w!=null ? -n.w : n.w;
      const measurement=this.daily ? fmt(n.energy,2)+" kWh" : fmt(Number.isFinite(displayWatts) && Math.abs(displayWatts) < 0.5 ? 0 : displayWatts)+" W";
      const split = this.daily && n.flows?.length;
      const readings = split ? n.flows.map(([label, value], index) =>
        '<text y="'+(9+index*12)+'" font-size="10">'+label+' '+fmt(value,2)+' kWh</text>'
      ).join("") : '<text class="value" y="23">'+measurement+'</text>';
      let overlay="";
      if(n.type==="battery" && Number.isFinite(n.soc)){
        const level=Math.max(0,Math.min(100,n.soc))/100;
        const top=47-94*level;
        const edge=Math.sqrt(Math.max(0,47*47-top*top));
        if(level===1)overlay='<circle r="47" style="fill:'+n.color+';opacity:.28"/>';
        else if(level>0)overlay='<path d="M'+(-edge)+' '+top+' H'+edge+' A47 47 0 '+(level>.5?1:0)+' 1 '+(-edge)+' '+top+'Z" fill="'+n.color+'" opacity=".28"/>';
      }
      if(n.flash>0)overlay+='<circle r="52" style="fill:none;stroke-width:5;animation:halo 1.2s linear both;animation-delay:-'+(1-n.flash)*1.2+'s" class="halo" stroke="'+escape(n.color)+'"/>';
      const mix=n.house?houseMix(this.daily?this.totals?.mix:liveHouseMix(source,used),this.daily,hues,measurement):"";
      const share=this.daily && this.showShare && (n.meter || n===remainder) && this.totals?.used>0 && Number.isFinite(n.energy)
        ? '<text y="39" font-size="11">'+fmt(100*n.energy/this.totals.used,1)+' %</text>':"";
      const action=n.house && this.daily?' data-action="share"':n.power?' data-power="'+escape(n.power)+'" data-name="'+escape(n.name)+'"':"";
      if(n.meter && n.meter===c.vehicle_meter){
        const soc=number(h,c.vehicle_soc);
        const label=this.daily?"Heute "+fmt(n.energy,2)+" kWh":
          (n.w>0?"Lädt · ":"")+(Math.abs(n.w)>=1000?fmt(n.w/1000,1)+" kW":fmt(n.w)+" W");
        const bar=soc!=null && soc>=0 && soc<=100?'<rect x="-45" y="36" width="61" height="5" rx="2" fill="var(--divider-color,#555)"/><rect x="-45" y="36" width="'+(61*soc/100)+'" height="5" rx="2" fill="'+escape(n.color)+'"/><text x="36" y="42" font-size="10">'+fmt(soc)+' %</text>':"";
        nodes.push('<g '+action+' data-entity="'+escape(n.entity||"")+'" transform="translate('+x+' '+y+')" style="color:'+escape(n.color)+'"><title>'+escape(n.name)+'</title>'+carGraphic(c.vehicle_image)+'<text y="31" font-size="13">'+label+'</text>'+bar+(share?'<g transform="translate(0 17)">'+share+'</g>':"")+'</g>');
        return;
      }
      nodes.push('<g '+action+' transform="translate('+x+' '+y+')" data-entity="'+escape(n.entity||"")+'"><title>'+escape(n.name)+'</title><circle r="49" stroke="'+n.color+'"/>'+overlay+(mix||(text+readings))+share+(n.soc!=null?'<text y="39" font-size="11">'+fmt(n.soc)+' %</text>':'')+'</g>');
    };
    const points=source.map((s,i)=>({...s,x:cx+(i-(source.length-1)/2)*124}));
    for(const s of points){
      const reverse=s.w<0;route('source:'+points.indexOf(s)+':'+reverse,reverse?cx:s.x,reverse?homeY-49:sourceY+49,reverse?s.x:cx,reverse?sourceY+49:homeY-49,s.color,s.w);node(s,s.x,sourceY);
    }
    // A grid export can also originate from storage. Only animate direct PV export when unambiguous.
    const g=points.find(s=>s.type==="grid"),p=points.find(s=>s.type==="solar"),b=points.find(s=>s.type==="battery");
    const bridge=(left,right,color,active)=>{if(!left||!right||Math.abs(left.x-right.x)!==124)return;
      const sign=Math.sign(right.x-left.x);route('bridge:'+left.type+':'+right.type,left.x+49*sign,sourceY,right.x-49*sign,sourceY,color,active?Math.min(Math.abs(left.w),Math.abs(right.w)):0);};
    bridge(p,g,hues.solar,p?.w>0 && g?.w<0 && points.filter(s=>s.type==="battery").every(s=>s.w!=null && s.w<=0));
    bridge(g,b,hues.battery,g?.w>0 && b?.w<0 && points.filter(s=>s.type==="solar").every(s=>s.w===0));
    devices.forEach((n,i)=>{
      const row=Math.floor(i/cols),count=Math.min(cols,devices.length-row*cols),x=cx+(i%cols-(count-1)/2)*124,y=375+row*138;
      route('device:'+n.meter,cx,homeY+49,x,y-(n.meter===c.vehicle_meter?(c.vehicle_image?44:24):49),n.color,n.w,n.energy);node(n,x,y);
    });
    const remainderX=cx+124;
    route('remainder',cx+49,homeY,remainderX-49,homeY,remainder.color,remainder.w,remainder.energy);
    node(remainder,remainderX,homeY);
    node({house:true,name:"Hausverbrauch",energy:this.totals?.used,w:used,color:"#e2c3ff"},cx,homeY);
    const values=this.totals||{},currency=h.config.currency||"EUR";
    const tiles=[
      ["Hausverbrauch",values.used,"kWh"],["Netzbezug",values.imported,"kWh"],
      ["Einspeisung",values.exported,"kWh"],["Solarproduktion",values.solar,"kWh"],
      ["Batterie geladen",values.charged,"kWh"],["Batterie entladen",values.discharged,"kWh"],
      ["Stromkosten netto",values.cost,currency]
    ].map(([label,value,unit])=>'<div><span>'+label+'</span><strong>'+fmt(value,2)+' <small>'+escape(unit)+'</small></strong></div>').join("");
    const height=devices.length?460+138*(Math.ceil(devices.length/cols)-1):300;
    const tariff=sources.find(s=>s.type==="grid");
    const price=tariff?.entity_energy_price?number(h,tariff.entity_energy_price):tariff?.number_energy_price;
    const exportPrice=c.export_price_entity?number(h,c.export_price_entity):tariff?.entity_energy_price_export?number(h,tariff.entity_energy_price_export):tariff?.number_energy_price_export;
    const priceParts=["Ø Netzbezug heute "+fmt(values.averagePrice,3)];
    if(Number.isFinite(price))priceParts.push("Bezug aktuell "+fmt(price,2));
    if(Number.isFinite(exportPrice))priceParts.push("Einspeisung "+fmt(exportPrice,2));
    const prices='<small class="price">'+priceParts.join(" · ")+' '+escape(currency)+'/kWh</small>';
    const modes=[["live","Live · W"],["daily","Heute · kWh"]].map(([id,label])=>
      '<button type="button" data-mode="'+id+'" aria-pressed="'+((id==="daily")===Boolean(this.daily))+'">'+label+'</button>').join("");
    const controls='<div class="modes" role="group" aria-label="Anzeige des Energieflusses"><span>Energiefluss</span>'+modes+'</div>';
    const pane=this.history?'<div class="history"><b>'+escape(this.history.name)+' · Letzte 30 Minuten</b><button data-action="close" aria-label="Verlauf schließen">×</button><div>'+this.history.body+'</div><button data-action="details">Entitätsdetails</button></div>':"";
    const html='<style>'+CSS_TEXT+COMPACT_CSS+'</style><ha-card><header><b>'+escape(c.title||"Energiefluss")+'</b><span>Heute</span>'+prices+'</header><section>'+tiles+'</section>'+controls+(this.error?'<aside>Statistikabruf fehlgeschlagen · letzter verfügbarer Stand</aside>':'')+'<div class="flow-frame"><svg viewBox="0 0 '+width+' '+height+'" aria-label="'+(this.daily?'Energiefluss heute':'Aktueller Energiefluss')+'">'+lines.join("")+nodes.join("")+'</svg><div class="device-icons">'+icons.join("")+'</div></div>'+pane+'</ha-card>';
    if(html!==this.rendered){
      this.rendered=html;
      this.shadowRoot.innerHTML=html;
      this.observeDiagram();
      // Replacing the SVG restarts CSS animations. Resume each wire at its
      // previous phase, integrating elapsed time at its previous speed.
      const now=performance.now();
      const previous=this.flowPhases;
      this.flowPhases=new Map();
      this.shadowRoot.querySelectorAll("path.dots").forEach((path,index)=>{
        const {key,duration}=activeFlows[index];
        const old=previous?.get(key);
        const phase=old?(old.phase+(now-old.time)/(1000*old.duration))%1:0;
        path.style.animationDelay=(-phase*duration)+"s";
        this.flowPhases.set(key,{phase,time:now,duration});
      });
    }
  }
}
const CSS_TEXT='.vehicle-photo + .car-icon{display:none}.modes{display:flex;gap:4px;align-items:center;margin:14px 0}.modes span{font-size:.85rem;margin-right:6px}.modes button{font:inherit;font-size:.85rem;color:var(--primary-text-color);background:var(--secondary-background-color);border:1px solid var(--divider-color);border-radius:8px;min-height:40px;padding:4px 12px;cursor:pointer}.modes button[aria-pressed=true]{background:var(--primary-color);color:var(--text-primary-color,white)}:host{display:block}ha-card{display:block;padding:clamp(12px,2vw,24px);color:var(--primary-text-color)}header{display:flex;align-items:baseline;gap:14px;margin-bottom:12px}header{flex-wrap:wrap}.price{margin-left:auto}header b{font-size:1.4rem}header span,section span,small,aside{color:var(--secondary-text-color)}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(7rem,100%),1fr));gap:6px}section div{min-width:0;padding:10px 6px;border-radius:10px;background:var(--secondary-background-color)}section span,section strong{display:block}section span{font-size:.78rem}section strong{font-size:1.15rem;margin-top:4px;font-variant-numeric:tabular-nums}small{font-size:.75em}svg{display:block;width:100%;max-height:clamp(320px,69dvh,900px);margin:auto}circle{fill:var(--ha-card-background,var(--card-background-color,#222));stroke-width:3}text{fill:var(--primary-text-color);text-anchor:middle;font-family:inherit}.value{font-weight:650;font-size:16px}.wire,.dots{fill:none;stroke-linecap:round}.wire{stroke-width:3;opacity:.38}.dots{stroke-width:6;stroke-dasharray:.1 63.9;animation:travel 1.6s linear infinite}@keyframes travel{to{stroke-dashoffset:-64}}@media(prefers-reduced-motion:reduce){.dots{animation:none}}';
const COMPACT_CSS = `
.flow-frame{position:relative}.device-icons{position:absolute;inset:0;pointer-events:none}.device-icons ha-icon{position:absolute;visibility:hidden;transform:translate(-50%,-50%);width:var(--mdc-icon-size);height:var(--mdc-icon-size)}

@keyframes halo { from {opacity:.8} to {opacity:0} }
@media(prefers-reduced-motion:reduce){.halo{display:none}}
.history { padding:8px; background:var(--secondary-background-color); border-radius:8px }
.history button {font:inherit;color:inherit;background:transparent;border:0;padding:8px;cursor:pointer}.history button[data-action=close]{float:right}.history-chart{height:72px;color:var(--primary-color)}

:host { container-type: inline-size; }
@container (max-width: 1100px) {
  ha-card { padding: 12px; }
  header { gap: 8px; margin-bottom: 8px; }
  header b { font-size: 1.2rem; }
  section { grid-template-columns: repeat(auto-fit, minmax(min(6.35rem, 100%), 1fr)); gap: 4px; }
  section div { padding: 6px 4px; }
  section span { font-size: .74rem; line-height: 1.2; overflow-wrap: anywhere; }
  section strong { font-size: 1rem; margin-top: 2px; }
  .modes { margin: 7px 0; }
  svg { max-height: max(0px, calc(clamp(260px, min(64dvh, calc(100dvh - 245px)), 650px) - 24px - env(safe-area-inset-bottom, 0px))); }
}`;
if(!customElements.get(TAG))customElements.define(TAG,EnergyFlowDashboard);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type===TAG))window.customCards.push({type:TAG,name:"Energiefluss Dashboard",description:"Live-Leistung und heutige Strombilanz aus dem Energie-Dashboard."});
