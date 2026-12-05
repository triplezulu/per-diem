import React, { useEffect, useMemo, useRef, useState } from "react";
import { jsPDF } from "jspdf";

function Card(props: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={"rounded-2xl border border-slate-200/80 shadow-sm bg-white/95 backdrop-blur-sm " + (props.className || "")} />;
}
function CardHeader(props: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={"px-4 pt-4 " + (props.className || "")} />;
}
function CardTitle(props: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 {...props} className={"text-lg font-semibold " + (props.className || "")} />;
}
const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function CardContent(props, ref) {
  return <div ref={ref} {...props} className={"p-4 " + (props.className || "")} />;
});
function Button({ variant = "default", className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "outline" | "secondary" }) {
  const base = "inline-flex items-center justify-center rounded-xl px-3 py-2 text-sm font-medium shadow-sm transition disabled:opacity-50";
  const variants: Record<string, string> = {
    default: "bg-slate-900 text-white hover:bg-slate-800",
    outline: "border border-slate-300 bg-white hover:bg-slate-50 text-slate-800",
    secondary: "bg-slate-100 text-slate-800 hover:bg-slate-200",
  };
  return <button {...rest} className={`${base} ${variants[variant]} ${className}`} />;
}
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`w-full rounded-xl border px-3 py-2 text-sm ${props.className || ""}`} />;
}
function Badge(props: React.HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={`inline-flex items-center rounded-full border px-2 py-1 text-xs ${props.className || ""}`} />;
}
const Icon = (p:any)=> <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p} />;
function IconPlus(props:any){ return <Icon {...props}><path d="M12 5v14"/><path d="M5 12h14"/></Icon>; }
function IconTrash(props:any){ return <Icon {...props}><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></Icon>; }
function IconEdit(props:any){ return <Icon {...props}><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></Icon>; }
function IconUpload(props:any){ return <Icon {...props}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></Icon>; }

type Location = { country: string; city: string };
type Rate = { country: string; city?: string | null; full_day_eur: number; eight_plus_eur: number };
type Employee = { id: string; name: string; basePrimary: Location; baseSecondary: Location };
type MovementType = "FLIGHT" | "TRV" | "MANUAL";
type Leg = { id: string; startUtc: string; endUtc: string; from: Location; to: Location; movementType?: MovementType; source?: "ICS" | "MANUAL"; label?: string; trvRouteProvided?: boolean; trvDraft?: boolean; trvImportKey?: string; confirmedTrvKey?: string };
type ParsedIcsEvent = {
  kind: "FLIGHT" | "TRV" | "ON" | "OTHER";
  summary: string;
  startUtc: string;
  endUtc: string;
  locationText: string;
  fromIcao?: string;
  toIcao?: string;
  from?: Location;
  to?: Location;
};
type RawIcsDiagnostics = {
  eventCount: number;
  rawFrom: string;
  rawTo: string;
  rawTimedFrom: string;
  rawTimedTo: string;
  allDayCount: number;
  parsedTimedCount: number;
  unparsedTimedCount: number;
  selectedRawTimedEvents: Array<{date:string; summary:string; rawStart:string}>;
};
type DailyPerDiem = {
  date: string;
  startUtc: string;
  endUtc: string;
  awayHours: number;
  from: Location;
  to: Location;
  rateLocation: Location;
  dayType: "FULL" | "HALF" | "NONE";
  perDiemEUR: number;
  breakfastApplied: boolean;
  reason: string;
};

const emptyRates = [] as Rate[];
const defaultEmployees: Employee[] = [
  {
    id: "BER",
    name: "Default Pilot",
    basePrimary: { country: "Germany", city: "Berlin" },
    baseSecondary: { country: "Poland", city: "Warsaw" },
  },
];

function isPlaceholderEmployee(emp:Employee|null|undefined){
  return !!emp && emp.id==="BER" && emp.name.trim().toLowerCase()==="default pilot";
}
function isCompleteEmployee(emp:Employee|null|undefined){
  if(!emp || isPlaceholderEmployee(emp)) return false;
  return /^[A-Z]{3}$/.test(emp.id)
    && emp.name.trim().length>=2
    && emp.basePrimary.country.trim().length>0
    && emp.basePrimary.city.trim().length>0;
}

const CITY_COUNTRY_ONLY_SENTINEL = "__country_only__";
const LS_RATES_KEY = "perdiem_rates_v1";
const LS_RATES_YEAR_KEY = "perdiem_rates_year_v1";
const LS_TRIPS_KEY = "perdiem_trips_v2";
const LS_EMPLOYEES_KEY = "perdiem_employees_v1";
const LS_FL3XX_SETTINGS_KEY = "perdiem_fl3xx_settings_v1";
const LS_FL3XX_ARCHIVE_KEY = "perdiem_fl3xx_archive_v1";
const LS_FL3XX_HIDDEN_KEY = "perdiem_fl3xx_hidden_v1";
const LS_ONBOARDING_KEY = "perdiem_onboarding_complete_v1";
const DEFAULT_FL3XX_PROXY_URL = "https://fl3xx-perdiem-proxy.triplezulu.workers.dev/";

const SAFE_BASE_URL: string = (() => {
  try {
    // @ts-ignore
    const b = (import.meta && (import.meta as any).env && (import.meta as any).env.BASE_URL) || "/";
    return typeof b === "string" ? (b.endsWith("/") ? b : b + "/") : "/";
  } catch { return "/"; }
})();
const DEFAULT_LOGO_URL = SAFE_BASE_URL + "logo.png";
const rateCandidatesForYear=(year:number)=>[SAFE_BASE_URL + `per_diem_${year}.json`, `/per_diem_${year}.json`];

function normalizeRates(jsonData: any): Rate[] {
  if (Array.isArray(jsonData)) {
    return jsonData.map((r:any) => ({
      country: String(r?.country || "").trim(),
      city: r?.city == null ? null : String(r.city).trim(),
      full_day_eur: Number(r?.full_day_eur || 0),
      eight_plus_eur: Number(r?.eight_plus_eur || 0),
    })).filter((r:Rate) => r.country);
  }
  if (jsonData && Array.isArray(jsonData.countries)) {
    const out: Rate[] = [];
    for (const c of jsonData.countries) {
      const country = String(c?.country || "").trim();
      if (!country) continue;
      for (const e of (Array.isArray(c?.entries) ? c.entries : [])) {
        out.push({
          country,
          city: e?.city == null ? null : String(e.city).trim(),
          full_day_eur: Number(e?.full_day_eur || 0),
          eight_plus_eur: Number(e?.eight_plus_eur || 0),
        });
      }
    }
    return out;
  }
  return [];
}

function parseCSV(text: string): Rate[] {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const header = lines[0].split(",").map(h => h.trim().toLowerCase());
  const idx = {
    country: header.indexOf("country"), city: header.indexOf("city"),
    full: header.indexOf("full_day_eur"), eight: header.indexOf("eight_plus_eur"),
  };
  const out: Rate[] = [];
  for (let i=1;i<lines.length;i++) {
    const row = lines[i]; const cols:string[]=[]; let cur=""; let inQ=false;
    for (let j=0;j<row.length;j++) {
      const ch=row[j];
      if (ch==='"') { if (inQ && row[j+1]==='"') { cur+='"'; j++; } else inQ=!inQ; }
      else if (ch===',' && !inQ) { cols.push(cur); cur=""; }
      else cur+=ch;
    }
    cols.push(cur);
    const get=(k:number)=> (k>=0 && k<cols.length ? cols[k].trim() : "");
    const country=get(idx.country); if(!country) continue;
    out.push({ country, city:get(idx.city)||null, full_day_eur:Number(get(idx.full)||0), eight_plus_eur:Number(get(idx.eight)||0) });
  }
  return out;
}

function buildCountryCityMap(rates: Rate[]) {
  const map = new Map<string, Set<string>>();
  for (const r of rates) {
    const c = (r.country||"").trim(); const city=(r.city??"").trim();
    if (!c) continue;
    if (!map.has(c)) map.set(c, new Set());
    if (city) map.get(c)!.add(city);
  }
  return map;
}
const countryListFromMap=(m:Map<string,Set<string>>)=>Array.from(m.keys()).sort();
const citiesFor=(m:Map<string,Set<string>>,c:string)=>Array.from(m.get(c)||new Set<string>()).sort();
const cityToSelectValue=(city:string)=>city && city.trim()!=="" ? city : CITY_COUNTRY_ONLY_SENTINEL;
const selectValueToCity=(v:string)=>v===CITY_COUNTRY_ONLY_SENTINEL?"":v;
const sameLoc=(a?:Location,b?:Location)=>!!a&&!!b&&(a.country||"")===(b.country||"")&&(a.city||"")===(b.city||"");
const locLabel=(l:Location)=>`${l.country}${l.city ? ", "+l.city : ""}`;
const COUNTRY_ISO2:Record<string,string>={"Afghanistan":"AF","Albania":"AL","Algeria":"DZ","American Samoa":"AS","Andorra":"AD","Angola":"AO","Anguilla":"AI","Antarctica":"AQ","Antigua and Barbuda":"AG","Arab Republic of Egypt":"EG","Argentina":"AR","Argentine Republic":"AR","Armenia":"AM","Aruba":"AW","Australia":"AU","Austria":"AT","Azerbaijan":"AZ","Bahamas":"BS","Bahrain":"BH","Bangladesh":"BD","Barbados":"BB","Belarus":"BY","Belgium":"BE","Belize":"BZ","Benin":"BJ","Bermuda":"BM","Bhutan":"BT","Bolivarian Republic of Venezuela":"VE","Bolivia":"BO","Bolivia, Plurinational State of":"BO","Bonaire, Sint Eustatius and Saba":"BQ","Bosnia and Herzegovina":"BA","Botswana":"BW","Bouvet Island":"BV","Brazil":"BR","British Indian Ocean Territory":"IO","British Virgin Islands":"VG","Brunei":"BN","Brunei Darussalam":"BN","Bulgaria":"BG","Burkina Faso":"BF","Burundi":"BI","Cabo Verde":"CV","Cambodia":"KH","Cameroon":"CM","Canada":"CA","Cape Verde":"CV","Cayman Islands":"KY","Central African Republic":"CF","Chad":"TD","Chile":"CL","China":"CN","Christmas Island":"CX","Cocos (Keeling) Islands":"CC","Colombia":"CO","Commonwealth of Dominica":"DM","Commonwealth of the Bahamas":"BS","Commonwealth of the Northern Mariana Islands":"MP","Comoros":"KM","Congo":"CG","Congo, Democratic Republic of":"CD","Congo, Republic of":"CG","Congo, The Democratic Republic of the":"CD","Cook Islands":"CK","Costa Rica":"CR","Croatia":"HR","Cuba":"CU","Curaçao":"CW","Cyprus":"CY","Czech Republic":"CZ","Czechia":"CZ","Côte d'Ivoire":"CI","Côte d’Ivoire":"CI","Democratic People's Republic of Korea":"KP","Democratic Republic of Sao Tome and Principe":"ST","Democratic Republic of Timor-Leste":"TL","Democratic Socialist Republic of Sri Lanka":"LK","Denmark":"DK","Djibouti":"DJ","Dominica":"DM","Dominican Republic":"DO","Eastern Republic of Uruguay":"UY","Ecuador":"EC","Egypt":"EG","El Salvador":"SV","Equatorial Guinea":"GQ","Eritrea":"ER","Estonia":"EE","Eswatini":"SZ","Ethiopia":"ET","Falkland Islands (Malvinas)":"FK","Faroe Islands":"FO","Federal Democratic Republic of Ethiopia":"ET","Federal Democratic Republic of Nepal":"NP","Federal Republic of Germany":"DE","Federal Republic of Nigeria":"NG","Federal Republic of Somalia":"SO","Federated States of Micronesia":"FM","Federative Republic of Brazil":"BR","Fiji":"FJ","Finland":"FI","France":"FR","French Guiana":"GF","French Polynesia":"PF","French Republic":"FR","French Southern Territories":"TF","Gabon":"GA","Gabonese Republic":"GA","Gambia":"GM","Georgia":"GE","Germany":"DE","Ghana":"GH","Gibraltar":"GI","Grand Duchy of Luxembourg":"LU","Greece":"GR","Greenland":"GL","Grenada":"GD","Guadeloupe":"GP","Guam":"GU","Guatemala":"GT","Guernsey":"GG","Guinea":"GN","Guinea-Bissau":"GW","Guyana":"GY","Haiti":"HT","Hashemite Kingdom of Jordan":"JO","Heard Island and McDonald Islands":"HM","Hellenic Republic":"GR","Holy See (Vatican City State)":"VA","Honduras":"HN","Hong Kong":"HK","Hong Kong Special Administrative Region of China":"HK","Hungary":"HU","Iceland":"IS","Independent State of Papua New Guinea":"PG","Independent State of Samoa":"WS","India":"IN","Indonesia":"ID","Iran":"IR","Iran, Islamic Republic of":"IR","Iraq":"IQ","Ireland":"IE","Islamic Republic of Afghanistan":"AF","Islamic Republic of Iran":"IR","Islamic Republic of Mauritania":"MR","Islamic Republic of Pakistan":"PK","Isle of Man":"IM","Israel":"IL","Italian Republic":"IT","Italy":"IT","Jamaica":"JM","Japan":"JP","Jersey":"JE","Jordan":"JO","Kazakhstan":"KZ","Kenya":"KE","Kingdom of Bahrain":"BH","Kingdom of Belgium":"BE","Kingdom of Bhutan":"BT","Kingdom of Cambodia":"KH","Kingdom of Denmark":"DK","Kingdom of Eswatini":"SZ","Kingdom of Lesotho":"LS","Kingdom of Morocco":"MA","Kingdom of Norway":"NO","Kingdom of Saudi Arabia":"SA","Kingdom of Spain":"ES","Kingdom of Sweden":"SE","Kingdom of Thailand":"TH","Kingdom of Tonga":"TO","Kingdom of the Netherlands":"NL","Kiribati":"KI","Korea, Democratic People's Republic":"KP","Korea, Democratic People's Republic of":"KP","Korea, Republic of":"KR","Kuwait":"KW","Kyrgyz Republic":"KG","Kyrgyzstan":"KG","Lao People's Democratic Republic":"LA","Laos":"LA","Latvia":"LV","Lebanese Republic":"LB","Lebanon":"LB","Lesotho":"LS","Liberia":"LR","Libya":"LY","Liechtenstein":"LI","Lithuania":"LT","Luxembourg":"LU","Macao":"MO","Macao Special Administrative Region of China":"MO","Madagascar":"MG","Malawi":"MW","Malaysia":"MY","Maldives":"MV","Mali":"ML","Malta":"MT","Marshall Islands":"MH","Martinique":"MQ","Mauritania":"MR","Mauritius":"MU","Mayotte":"YT","Mexico":"MX","Micronesia, Federated States of":"FM","Moldova":"MD","Moldova, Republic of":"MD","Monaco":"MC","Mongolia":"MN","Montenegro":"ME","Montserrat":"MS","Morocco":"MA","Mozambique":"MZ","Myanmar":"MM","Namibia":"NA","Nauru":"NR","Nepal":"NP","Netherlands":"NL","New Caledonia":"NC","New Zealand":"NZ","Nicaragua":"NI","Niger":"NE","Nigeria":"NG","Niue":"NU","Norfolk Island":"NF","North Korea":"KP","North Macedonia":"MK","Northern Mariana Islands":"MP","Norway":"NO","Oman":"OM","Pakistan":"PK","Palau":"PW","Palestine, State of":"PS","Palestinian Territories":"PS","Panama":"PA","Papua New Guinea":"PG","Paraguay":"PY","People's Democratic Republic of Algeria":"DZ","People's Republic of Bangladesh":"BD","People's Republic of China":"CN","Peru":"PE","Philippines":"PH","Pitcairn":"PN","Plurinational State of Bolivia":"BO","Poland":"PL","Portugal":"PT","Portuguese Republic":"PT","Principality of Andorra":"AD","Principality of Liechtenstein":"LI","Principality of Monaco":"MC","Puerto Rico":"PR","Qatar":"QA","Republic of Albania":"AL","Republic of Angola":"AO","Republic of Armenia":"AM","Republic of Austria":"AT","Republic of Azerbaijan":"AZ","Republic of Belarus":"BY","Republic of Benin":"BJ","Republic of Bosnia and Herzegovina":"BA","Republic of Botswana":"BW","Republic of Bulgaria":"BG","Republic of Burundi":"BI","Republic of Cabo Verde":"CV","Republic of Cameroon":"CM","Republic of Chad":"TD","Republic of Chile":"CL","Republic of Colombia":"CO","Republic of Costa Rica":"CR","Republic of Croatia":"HR","Republic of Cuba":"CU","Republic of Cyprus":"CY","Republic of Côte d'Ivoire":"CI","Republic of Djibouti":"DJ","Republic of Ecuador":"EC","Republic of El Salvador":"SV","Republic of Equatorial Guinea":"GQ","Republic of Estonia":"EE","Republic of Fiji":"FJ","Republic of Finland":"FI","Republic of Ghana":"GH","Republic of Guatemala":"GT","Republic of Guinea":"GN","Republic of Guinea-Bissau":"GW","Republic of Guyana":"GY","Republic of Haiti":"HT","Republic of Honduras":"HN","Republic of Iceland":"IS","Republic of India":"IN","Republic of Indonesia":"ID","Republic of Iraq":"IQ","Republic of Kazakhstan":"KZ","Republic of Kenya":"KE","Republic of Kiribati":"KI","Republic of Latvia":"LV","Republic of Liberia":"LR","Republic of Lithuania":"LT","Republic of Madagascar":"MG","Republic of Malawi":"MW","Republic of Maldives":"MV","Republic of Mali":"ML","Republic of Malta":"MT","Republic of Mauritius":"MU","Republic of Moldova":"MD","Republic of Mozambique":"MZ","Republic of Myanmar":"MM","Republic of Namibia":"NA","Republic of Nauru":"NR","Republic of Nicaragua":"NI","Republic of North Macedonia":"MK","Republic of Palau":"PW","Republic of Panama":"PA","Republic of Paraguay":"PY","Republic of Peru":"PE","Republic of Poland":"PL","Republic of San Marino":"SM","Republic of Senegal":"SN","Republic of Serbia":"RS","Republic of Seychelles":"SC","Republic of Sierra Leone":"SL","Republic of Singapore":"SG","Republic of Slovenia":"SI","Republic of South Africa":"ZA","Republic of South Sudan":"SS","Republic of Suriname":"SR","Republic of Tajikistan":"TJ","Republic of Trinidad and Tobago":"TT","Republic of Tunisia":"TN","Republic of Türkiye":"TR","Republic of Uganda":"UG","Republic of Uzbekistan":"UZ","Republic of Vanuatu":"VU","Republic of Yemen":"YE","Republic of Zambia":"ZM","Republic of Zimbabwe":"ZW","Republic of the Congo":"CG","Republic of the Gambia":"GM","Republic of the Marshall Islands":"MH","Republic of the Niger":"NE","Republic of the Philippines":"PH","Republic of the Sudan":"SD","Romania":"RO","Russia":"RU","Russian Federation":"RU","Rwanda":"RW","Rwandese Republic":"RW","Réunion":"RE","Saint Barthélemy":"BL","Saint Helena, Ascension and Tristan da Cunha":"SH","Saint Kitts and Nevis":"KN","Saint Lucia":"LC","Saint Martin (French part)":"MF","Saint Pierre and Miquelon":"PM","Saint Vincent and the Grenadines":"VC","Samoa":"WS","San Marino":"SM","Sao Tome and Principe":"ST","Saudi Arabia":"SA","Senegal":"SN","Serbia":"RS","Seychelles":"SC","Sierra Leone":"SL","Singapore":"SG","Sint Maarten (Dutch part)":"SX","Slovak Republic":"SK","Slovakia":"SK","Slovenia":"SI","Socialist Republic of Viet Nam":"VN","Solomon Islands":"SB","Somalia":"SO","South Africa":"ZA","South Georgia and the South Sandwich Islands":"GS","South Korea":"KR","South Sudan":"SS","Spain":"ES","Sri Lanka":"LK","State of Israel":"IL","State of Kuwait":"KW","State of Qatar":"QA","Sudan":"SD","Sultanate of Oman":"OM","Suriname":"SR","Svalbard and Jan Mayen":"SJ","Sweden":"SE","Swiss Confederation":"CH","Switzerland":"CH","Syria":"SY","Syrian Arab Republic":"SY","São Tomé and Príncipe":"ST","Taiwan":"TW","Taiwan, Province of China":"TW","Tajikistan":"TJ","Tanzania":"TZ","Tanzania, United Republic of":"TZ","Thailand":"TH","Timor-Leste":"TL","Togo":"TG","Togolese Republic":"TG","Tokelau":"TK","Tonga":"TO","Trinidad and Tobago":"TT","Tunisia":"TN","Turkmenistan":"TM","Turks and Caicos Islands":"TC","Tuvalu":"TV","Türkiye":"TR","Uganda":"UG","Ukraine":"UA","Union of the Comoros":"KM","United Arab Emirates":"AE","United Kingdom":"GB","United Kingdom of Great Britain and Northern Ireland":"GB","United Mexican States":"MX","United Republic of Tanzania":"TZ","United States":"US","United States Minor Outlying Islands":"UM","United States of America":"US","Uruguay":"UY","Uzbekistan":"UZ","Vanuatu":"VU","Vatican City":"VA","Venezuela":"VE","Venezuela, Bolivarian Republic of":"VE","Viet Nam":"VN","Vietnam":"VN","Virgin Islands of the United States":"VI","Virgin Islands, British":"VG","Virgin Islands, U.S.":"VI","Wallis and Futuna":"WF","Western Sahara":"EH","Yemen":"YE","Zambia":"ZM","Zimbabwe":"ZW","the State of Eritrea":"ER","the State of Palestine":"PS","Åland Islands":"AX"};
const countryCode=(country:string)=>COUNTRY_ISO2[country]||country.slice(0,2).toUpperCase();
const compactLocLabel=(l:Location)=>{
  const code=countryCode(l.country);
  const city=(l.city||"").trim();
  return city && city!=="Other" ? `${code} · ${city}` : code;
};
const compactReason=(it:DailyPerDiem)=>{
  const base=it.dayType==="FULL"?"Full day":it.dayType==="HALF"?">8h":"≤8h";
  return it.breakfastApplied ? `${base} · breakfast −20%` : base;
};
const isoDate=(d:Date)=>`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
const isoMinute=(d:Date)=>d.toISOString().slice(0,16);
const hhmm=(iso:string)=>iso.slice(11,16);
function formatSyncTimestamp(value:string){
  if(!value) return "";
  const d=new Date(value);
  if(Number.isNaN(d.getTime())) return value;
  return d.toLocaleString([],{
    year:"numeric",
    month:"2-digit",
    day:"2-digit",
    hour:"2-digit",
    minute:"2-digit",
  });
}

function defaultReportMonth(){
  const now=new Date();
  const y=now.getFullYear(), m=now.getMonth();
  const lastDay=new Date(y,m+1,0).getDate();
  const useCurrent=now.getDate()===lastDay;
  const d=useCurrent ? new Date(y,m,1) : new Date(y,m-1,1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
}
function monthDateBounds(month:string){
  const m=month.match(/^(\d{4})-(\d{2})$/);
  if(!m){ const d=new Date(); const ds=isoDate(d); return {from:ds,to:ds}; }
  const y=Number(m[1]), mo=Number(m[2]);
  const last=new Date(Date.UTC(y,mo,0)).getUTCDate();
  return {from:`${m[1]}-${m[2]}-01`,to:`${m[1]}-${m[2]}-${String(last).padStart(2,"0")}`};
}
function eventOverlapsDateRange(e:ParsedIcsEvent, fromDate:string, toDate:string){
  if(!e.startUtc || !e.endUtc) return false;
  const fromMs=new Date(`${fromDate}T00:00:00Z`).getTime();
  const toMs=new Date(`${toDate}T23:59:59Z`).getTime();
  const startMs=new Date(e.startUtc+":00Z").getTime();
  const endMs=new Date(e.endUtc+":00Z").getTime();
  return endMs>=fromMs && startMs<=toMs;
}
function shiftIsoDate(date:string,days:number){
  const d=new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate()+days);
  return isoDate(d);
}
function expandedContextRange(fromDate:string,toDate:string,days=7){
  return {from:shiftIsoDate(fromDate,-days),to:shiftIsoDate(toDate,days)};
}
function legOverlapsDateRange(l:Leg, fromDate:string, toDate:string){
  if(!l.startUtc || !l.endUtc) return false;
  const fromMs=new Date(`${fromDate}T00:00:00Z`).getTime();
  const toMs=new Date(`${toDate}T23:59:59Z`).getTime();
  const startMs=new Date(l.startUtc+":00Z").getTime();
  const endMs=new Date(l.endUtc+":00Z").getTime();
  return endMs>=fromMs && startMs<=toMs;
}
function replaceImportedLegsForRange(existing:Leg[], imported:Leg[], fromDate:string, toDate:string){
  const kept=existing.filter(l=>!(l.source==="ICS" && legOverlapsDateRange(l,fromDate,toDate)));
  const seen=new Set(kept.map(legKey));
  const merged=[...kept];
  for(const leg of imported){
    const key=legKey(leg);
    if(!seen.has(key)){ seen.add(key); merged.push(leg); }
  }
  return merged.sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
}

function combineManualWithArchive(existing:Leg[], archive:Leg[]){
  const manual=existing.filter(l=>l.source!=="ICS" && !looksLikePlaceholderLeg(l));
  const seen=new Set<string>();
  const merged:Leg[]=[];
  for(const leg of [...manual,...archive]){
    const key=legKey(leg);
    if(!seen.has(key)){ seen.add(key); merged.push(leg); }
  }
  if(!merged.length) return existing.length ? existing : [];
  return merged.sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
}
function eventFeedCoverage(events:ParsedIcsEvent[]){
  const timed=events.filter(e=>e.startUtc && e.endUtc);
  if(!timed.length) return null;
  const starts=timed.map(e=>e.startUtc.slice(0,10)).sort();
  const ends=timed.map(e=>e.endUtc.slice(0,10)).sort();
  return {from:starts[0],to:ends[ends.length-1]};
}
function rangeIntersection(aFrom:string,aTo:string,bFrom:string,bTo:string){
  const from=aFrom>bFrom?aFrom:bFrom;
  const to=aTo<bTo?aTo:bTo;
  return from<=to?{from,to}:null;
}
function movementTone(type?:MovementType){
  if(type==="FLIGHT") return {row:"border-l-4 border-l-sky-500 bg-sky-50/40",badge:"border-sky-200 bg-sky-100 text-sky-700"};
  if(type==="TRV") return {row:"border-l-4 border-l-amber-500 bg-amber-50/50",badge:"border-amber-200 bg-amber-100 text-amber-700"};
  return {row:"border-l-4 border-l-violet-500 bg-violet-50/50",badge:"border-violet-200 bg-violet-100 text-violet-700"};
}

function guessRatesByLocation(rates: Rate[], country:string, city:string) {
  const exact = rates.find(r=>r.country===country && (r.city||"")===(city||""));
  if (exact) return exact;
  return rates.find(r=>r.country===country && (!r.city || r.city==="Other" || r.city==="")) || null;
}
function toCSV(rows:string[][]){
  return rows.map(r=>r.map(c=>{const s=String(c??""); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(",")).join("\n");
}


function makeId(){
  try { return (globalThis as any).crypto?.randomUUID?.() || Math.random().toString(36).slice(2); }
  catch { return Math.random().toString(36).slice(2); }
}

function unescapeIcsText(value:string){
  return value.replace(/\\n/gi,"\n").replace(/\\,/g,",").replace(/\\;/g,";").replace(/\\\\/g,"\\");
}
function unfoldIcs(text:string){ return text.replace(/\r?\n[ \t]/g,""); }
function readIcsProperty(block:string, name:string){
  const line=block.split(/\r?\n/).find(l=>l.toUpperCase().startsWith(name.toUpperCase()+":") || l.toUpperCase().startsWith(name.toUpperCase()+";"));
  if(!line) return "";
  const idx=line.indexOf(":");
  return idx>=0 ? line.slice(idx+1) : "";
}
function parseIcsUtc(value:string){
  const v=value.trim();
  const m=v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?Z$/);
  if(!m) return "";
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
}
function airportLocationFromBlock(block:string, rates:Rate[], fallbackIcao:string):Location{
  const clean=unescapeIcsText(block).replace(/\s+/g," ").trim();
  const comma=clean.lastIndexOf(",");
  const country=comma>=0 ? clean.slice(comma+1).trim() : "";
  const hay=clean.toLowerCase();
  const cityCandidates=rates
    .filter(r=>r.country===country && !!r.city && r.city!=="Other")
    .map(r=>String(r.city))
    .sort((a,b)=>b.length-a.length);
  const matchedCity=(fallbackIcao==="EGLL" && country==="United Kingdom" && cityCandidates.includes("London"))
    ? "London" : cityCandidates.find(c=>hay.includes(c.toLowerCase())) || "";
  // Keep the country for rate fallback. ICAO stays in the event metadata, while city
  // is only set when it can be matched confidently to the per-diem dataset.
  return {country, city:matchedCity};
}
function parseIcsCalendar(text:string, rates:Rate[]):ParsedIcsEvent[]{
  const unfolded=unfoldIcs(text);
  const blocks=unfolded.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) || [];
  const events:ParsedIcsEvent[]=[];
  for(const block of blocks){
    const summary=unescapeIcsText(readIcsProperty(block,"SUMMARY")).trim();
    const startUtc=parseIcsUtc(readIcsProperty(block,"DTSTART"));
    const endUtc=parseIcsUtc(readIcsProperty(block,"DTEND"));
    const locationText=unescapeIcsText(readIcsProperty(block,"LOCATION"));
    const upper=summary.toUpperCase().trim();
    const route=summary.match(/\b([A-Z]{4})-([A-Z]{4})\b/);
    let kind:ParsedIcsEvent["kind"]="OTHER";
    if(upper==="ON") kind="ON";
    else if(upper==="TRV" || upper.startsWith("TRV ")) kind="TRV";
    else if(route) kind="FLIGHT";

    const ev:ParsedIcsEvent={kind,summary,startUtc,endUtc,locationText};
    if(route){
      ev.fromIcao=route[1]; ev.toIcao=route[2];
      const parts=locationText.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
      if(parts[0]) ev.from=airportLocationFromBlock(parts[0],rates,route[1]);
      if(parts[1]) ev.to=airportLocationFromBlock(parts[1],rates,route[2]);
    }
    events.push(ev);
  }
  return events;
}
function inspectRawIcs(text:string, rates:Rate[], fromDate:string, toDate:string):RawIcsDiagnostics{
  const unfolded=unfoldIcs(text);
  const blocks=unfolded.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) || [];
  const rawDates:string[]=[];
  const rawTimedDates:string[]=[];
  let allDayCount=0;
  let parsedTimedCount=0;
  let unparsedTimedCount=0;
  const selectedRawTimedEvents:Array<{date:string;summary:string;rawStart:string}>=[];

  for(const block of blocks){
    const summary=unescapeIcsText(readIcsProperty(block,"SUMMARY")).trim();
    const rawStart=readIcsProperty(block,"DTSTART").trim();
    const rawEnd=readIcsProperty(block,"DTEND").trim();
    const dm=rawStart.match(/(\d{4})(\d{2})(\d{2})/);
    const date=dm?`${dm[1]}-${dm[2]}-${dm[3]}`:"";
    const isTimed=/T\d{4}/.test(rawStart) || /T\d{4}/.test(rawEnd);

    if(date) rawDates.push(date);

    if(isTimed){
      if(date){
        rawTimedDates.push(date);
        if(date>=fromDate && date<=toDate) selectedRawTimedEvents.push({date,summary,rawStart});
      }
      const parsedStart=parseIcsUtc(rawStart);
      const parsedEnd=parseIcsUtc(rawEnd);
      if(parsedStart && parsedEnd) parsedTimedCount++;
      else unparsedTimedCount++;
    } else {
      allDayCount++;
    }
  }

  rawDates.sort();
  rawTimedDates.sort();

  return {
    eventCount:blocks.length,
    rawFrom:rawDates[0]||"",
    rawTo:rawDates[rawDates.length-1]||"",
    rawTimedFrom:rawTimedDates[0]||"",
    rawTimedTo:rawTimedDates[rawTimedDates.length-1]||"",
    allDayCount,
    parsedTimedCount,
    unparsedTimedCount,
    selectedRawTimedEvents:selectedRawTimedEvents.slice(0,20),
  };
}
function preferredProceedingHome(emp:Employee|null):Location|null{
  if(!emp) return null;
  if(emp.baseSecondary.country && emp.baseSecondary.city) return emp.baseSecondary;
  if(emp.basePrimary.country && emp.basePrimary.city) return emp.basePrimary;
  return null;
}
function buildLegsFromIcs(events:ParsedIcsEvent[], preferredHome:Location|null){
  const warnings:string[]=[];
  const usable=[...events].filter(e=>e.startUtc && e.endUtc).sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
  const flights=usable.filter(e=>e.kind==="FLIGHT");
  const legs:Leg[]=[];

  for(const e of flights){
    if(!e.from || !e.to || !e.from.country || !e.to.country){
      warnings.push(`Flight ${e.summary}: airport countries could not be read from LOCATION.`);
      continue;
    }
    legs.push({id:makeId(),startUtc:e.startUtc,endUtc:e.endUtc,from:{...e.from},to:{...e.to},movementType:"FLIGHT",source:"ICS",label:e.summary});
  }

  for(const e of usable.filter(x=>x.kind==="TRV")){
    if(e.fromIcao && e.toIcao && e.from?.country && e.to?.country){
      legs.push({id:makeId(),startUtc:e.startUtc,endUtc:e.endUtc,from:{...e.from},to:{...e.to},movementType:"TRV",source:"ICS",label:e.summary,trvRouteProvided:true});
      continue;
    }
    const s=new Date(e.startUtc+":00Z").getTime(), en=new Date(e.endUtc+":00Z").getTime();
    const prev=flights.filter(f=>new Date(f.endUtc+":00Z").getTime()<=s && f.to?.country).sort((a,b)=>new Date(b.endUtc+":00Z").getTime()-new Date(a.endUtc+":00Z").getTime())[0];
    const next=flights.filter(f=>new Date(f.startUtc+":00Z").getTime()>=en && f.from?.country).sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime())[0];
    let from:Location|null=null, to:Location|null=null;
    if(prev && next){ from={...prev.to!}; to={...next.from!}; }
    else if(next && preferredHome){ from={...preferredHome}; to={...next.from!}; }
    else if(prev && preferredHome){ from={...prev.to!}; to={...preferredHome}; }
    const unknown={country:"",city:""};
    legs.push({id:makeId(),startUtc:e.startUtc,endUtc:e.endUtc,from:from??{...unknown},to:to??{...unknown},movementType:"TRV",source:"ICS",label:e.summary});
    warnings.push(`TRV ${e.startUtc}–${e.endUtc}: confirm the route in Trip Legs before exporting.`);
  }

  legs.sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
  return {
    legs,
    warnings,
    stats:{flights:legs.filter(l=>l.movementType==="FLIGHT").length,trv:legs.filter(l=>l.movementType==="TRV").length,on:events.filter(e=>e.kind==="ON").length,other:events.filter(e=>e.kind==="OTHER").length}
  };
}
function isValidFl3xxFeedUrl(value:string){
  try {
    const u=new URL(value);
    return u.protocol==="https:" && u.hostname==="app.fl3xx.com" && /^\/api\/external\/ical\/personSchedules\/\d+\.ics$/.test(u.pathname);
  } catch { return false; }
}

function legKey(l:Leg){ return [l.startUtc,l.endUtc,l.from.country,l.from.city,l.to.country,l.to.city,l.movementType||"MANUAL"].join("|"); }
function needsTrvReview(l:Leg){
  return l.movementType==="TRV" && (l.trvDraft===true || (l.source==="ICS" && l.trvRouteProvided!==true));
}
function trvSourceKey(l:Leg){
  return l.trvImportKey ?? JSON.stringify([l.startUtc,l.endUtc,(l.label||"").trim().toUpperCase()]);
}
function trvHideKey(l:Leg){ return `trv:${trvSourceKey(l)}`; }
function validTrvReview(l:Leg){
  return !!l.from.country && !!l.to.country &&
    new Date(l.endUtc+":00Z").getTime()>new Date(l.startUtc+":00Z").getTime();
}
function reviewedTrv(l:Leg):Leg{
  return {...l,source:"MANUAL",trvDraft:false,
    confirmedTrvKey:l.source==="ICS"?trvSourceKey(l):l.confirmedTrvKey};
}
function activeReportLegs(legs:Leg[], hiddenKeys:string[]){
  const confirmed=new Set(legs.filter(l=>l.source==="MANUAL" && l.confirmedTrvKey).map(l=>l.confirmedTrvKey));
  return legs.filter(l=>l.source!=="ICS" || (!hiddenKeys.includes(legKey(l)) &&
    !(l.movementType==="TRV" && (hiddenKeys.includes(trvHideKey(l)) || confirmed.has(trvSourceKey(l))))));
}
function looksLikePlaceholderLeg(l:Leg){ return sameLoc(l.from,l.to) && l.startUtc.endsWith("T00:00") && l.endUtc.endsWith("T23:59"); }

function homeBasesFor(emp: Employee | null): Location[] {
  if (!emp) return [];
  const bases=[emp.basePrimary];
  if (emp.baseSecondary.country && emp.baseSecondary.city) bases.push(emp.baseSecondary);
  return bases;
}
function isHome(loc:Location, homes:Location[]) { return homes.some(h=>sameLoc(loc,h)); }
function isHomeCountry(loc:Location, homes:Location[]) {
  return !!loc?.country && homes.some(h=>h.country===loc.country);
}
function isUnknownCity(loc:Location){
  const city=(loc?.city||"").trim();
  return !city || city==="Other";
}

/**
 * FL3XX occasionally gives us only a country-rate location for an airport.
 * If a movement arrives in a configured home-base country with no usable city,
 * and the next movement departs from an exact configured home base in that same
 * country, infer that the pilot returned to that home base between the two.
 *
 * This prevents several stationary days at BER/WAW from being treated as
 * "away from base" simply because the arrival city was missing in the iCal.
 */
function normalizeHomeBaseContinuity(legs:Leg[], homes:Location[]){
  const sorted=[...legs]
    .filter(l=>l.startUtc && l.endUtc)
    .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime())
    .map(l=>({...l,from:{...l.from},to:{...l.to}}));

  for(let i=0;i<sorted.length;i++){
    const leg=sorted[i];

    if(isUnknownCity(leg.to) && isHomeCountry(leg.to,homes)){
      const next=sorted[i+1];
      if(next){
        const homesInCountry=homes.filter(h=>h.country===leg.to.country);

        // Strongest signal: the next movement explicitly departs from the configured base.
        const exactMatchingHome=homesInCountry.find(h=>sameLoc(next.from,h));
        if(exactMatchingHome){
          leg.to={...exactMatchingHome};
        }else{
          // Country-only FL3XX continuity repair:
          // arrival = "Poland" (no city), then after a multi-day stationary gap
          // the next movement also departs from "Poland" (no city).
          //
          // If this pilot has exactly ONE configured home base in that country,
          // infer that the stationary gap was spent at that base.
          //
          // We deliberately require >=24h to avoid turning ordinary overnight
          // stops / short connections in the same country into home-base returns.
          const nextFromUnknownSameCountry=
            isUnknownCity(next.from) &&
            next.from.country===leg.to.country;
          const gapMs=
            new Date(next.startUtc+":00Z").getTime()-
            new Date(leg.endUtc+":00Z").getTime();

          if(
            homesInCountry.length===1 &&
            nextFromUnknownSameCountry &&
            gapMs>=24*60*60*1000
          ){
            leg.to={...homesInCountry[0]};
          }
        }
      }
    }

    if(isUnknownCity(leg.from) && isHomeCountry(leg.from,homes)){
      const prev=sorted[i-1];
      if(prev){
        const matchingHome=homes.find(h=>
          h.country===leg.from.country &&
          sameLoc(prev.to,h)
        );
        if(matchingHome) leg.from={...matchingHome};
      }
    }
  }
  return sorted;
}

function summarizeTrips(legs:Leg[], homes:Location[]){
  const sorted=normalizeHomeBaseContinuity(legs,homes);
  let active=false;
  let closed=0;
  let open=0;
  let lastClosedAt:Location|null=null;
  for(const leg of sorted){
    const fromHome=isHome(leg.from,homes);
    const toHome=isHome(leg.to,homes);
    if(!active){
      if(fromHome && toHome) continue;
      active=true;
    }
    if(active && toHome){
      closed++;
      lastClosedAt=leg.to;
      active=false;
    }
  }
  if(active) open=1;
  return {closed,open,lastClosedAt};
}

function buildDailyPerDiems(legs:Leg[], rates:Rate[], homes:Location[], breakfastByDate:Record<string,boolean>): {items:DailyPerDiem[]; warnings:string[]} {
  const sorted=normalizeHomeBaseContinuity(legs,homes);
  const warnings:string[]=[];
  const originalSorted=[...legs]
    .filter(l=>l.startUtc && l.endUtc)
    .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
  for(let i=0;i<Math.min(originalSorted.length,sorted.length);i++){
    const before=originalSorted[i], after=sorted[i];
    if(isUnknownCity(before.to) && isHome(after.to,homes) && before.to.country===after.to.country){
      const nextOriginal=originalSorted[i+1];
      const exactNextBase=!!nextOriginal && homes.some(h=>sameLoc(nextOriginal.from,h));
      warnings.push(
        exactNextBase
          ? `Home-base inference: ${before.to.country} arrival was matched to ${after.to.city} because the next movement departs from that configured base.`
          : `Home-base inference: country-only ${before.to.country} arrival was matched to ${after.to.city} after a multi-day stationary gap before the next country-only departure.`
      );
    }
  }
  const trips:Array<{start:Date; end:Date; closed:boolean; legs:Leg[]; startLoc:Location; endLoc:Location}> = [];

  let active:null|{start:Date; legs:Leg[]; startLoc:Location}=null;
  for (const leg of sorted) {
    const s=new Date(leg.startUtc+":00Z"), e=new Date(leg.endUtc+":00Z");
    if (!(e>s)) { warnings.push(`Invalid leg: ${leg.startUtc} → ${leg.endUtc}`); continue; }
    const fromHome=isHome(leg.from,homes), toHome=isHome(leg.to,homes);
    if (!active) {
      if (fromHome && !toHome) active={start:s,legs:[leg],startLoc:leg.from};
      else if (!fromHome) active={start:s,legs:[leg],startLoc:leg.from};
      else continue; // home→home movement: no per diem trip
    } else {
      active.legs.push(leg);
    }
    if (active && toHome) {
      trips.push({start:active.start,end:e,closed:true,legs:active.legs,startLoc:active.startLoc,endLoc:leg.to});
      active=null;
    }
  }
  if (active && active.legs.length) {
    const last=active.legs[active.legs.length-1];
    const e=new Date(last.endUtc+":00Z");
    trips.push({start:active.start,end:e,closed:false,legs:active.legs,startLoc:active.startLoc,endLoc:last.to});
    if(isHomeCountry(last.to,homes) && !isHome(last.to,homes)){
      warnings.push("Possible missing TRV: the last movement entered a home-base country but did not reach the configured home base. Add a manual TRV if you proceeded home.");
    }else{
      warnings.push("Open trip: no return to a home base has been entered yet.");
    }
  }

  type Candidate = {
    date:string; start:Date; end:Date; awayHours:number; from:Location; to:Location; rateLocation:Location; order:number;
  };
  const candidates:Candidate[]=[];
  let order=0;

  for (const trip of trips) {
    const tripLegs=[...trip.legs].sort((a,b)=>new Date(a.endUtc+":00Z").getTime()-new Date(b.endUtc+":00Z").getTime());
    let day = new Date(Date.UTC(trip.start.getUTCFullYear(),trip.start.getUTCMonth(),trip.start.getUTCDate(),0,0,0));
    const lastDay = new Date(Date.UTC(trip.end.getUTCFullYear(),trip.end.getUTCMonth(),trip.end.getUTCDate(),0,0,0));
    while (day<=lastDay) {
      const dayEnd=new Date(day.getTime()+86_400_000);
      const segStart=new Date(Math.max(day.getTime(),trip.start.getTime()));
      const segEnd=new Date(Math.min(dayEnd.getTime(),trip.end.getTime()));
      if (segEnd>segStart) {
        const arrivals=tripLegs.filter(l=>{const t=new Date(l.endUtc+":00Z").getTime(); return t>=day.getTime() && t<dayEnd.getTime();});
        const starts=tripLegs.filter(l=>{const t=new Date(l.startUtc+":00Z").getTime(); return t>=day.getTime() && t<dayEnd.getTime();});

        // Location at start of this calendar day.
        let startLoc:Location = trip.startLoc;
        const earlierArrivals=tripLegs.filter(l=>new Date(l.endUtc+":00Z").getTime()<day.getTime());
        if (earlierArrivals.length) startLoc=earlierArrivals[earlierArrivals.length-1].to;
        else if (day.getTime()===Date.UTC(trip.start.getUTCFullYear(),trip.start.getUTCMonth(),trip.start.getUTCDate())) startLoc=trip.startLoc;

        // Last place actually reached before midnight.
        //
        // Return-day rule:
        // - exact return to a configured home base -> use the last location before home;
        // - crossing from a foreign country into ANY home-base country -> also use the
        //   foreign departure location for that travel day.
        //
        // Example: Paris -> Germany on the return day uses France/Paris.
        // A later full 24h in Germany, or a movement wholly within Germany, can use Germany.
        let endLoc:Location=startLoc;
        let rateLoc:Location=startLoc;
        for (const l of arrivals) {
          endLoc=l.to;
          const exactHomeArrival=isHome(l.to,homes);
          const entersHomeCountryFromAbroad=isHomeCountry(l.to,homes) && !isHomeCountry(l.from,homes);
          if (exactHomeArrival || entersHomeCountryFromAbroad) rateLoc=l.from;
          else rateLoc=l.to;
        }
        if (!arrivals.length) {
          endLoc=startLoc;
          rateLoc=startLoc;
        }

        // On departure day, display the first actual FROM. On subsequent days, show carry-over location.
        if (starts.length && day.getTime()===Date.UTC(trip.start.getUTCFullYear(),trip.start.getUTCMonth(),trip.start.getUTCDate())) {
          startLoc=starts[0].from;
        }

        candidates.push({
          date:isoDate(day), start:segStart, end:segEnd,
          awayHours:(segEnd.getTime()-segStart.getTime())/3_600_000,
          from:startLoc, to:endLoc, rateLocation:rateLoc, order:order++,
        });
      }
      day=dayEnd;
    }
  }

  // One per-diem result per calendar date, even if there were several separate legs/trips that day.
  const grouped=new Map<string,Candidate[]>();
  for (const c of candidates) { if(!grouped.has(c.date)) grouped.set(c.date,[]); grouped.get(c.date)!.push(c); }
  const items:DailyPerDiem[]=[];
  for (const date of Array.from(grouped.keys()).sort()) {
    const list=grouped.get(date)!.sort((a,b)=>a.start.getTime()-b.start.getTime());
    const first=list[0], last=list[list.length-1];
    const awayHours=list.reduce((s,c)=>s+c.awayHours,0);
    const rateLoc=last.rateLocation;
    const rate=guessRatesByLocation(rates,rateLoc.country,rateLoc.city);
    let dayType:DailyPerDiem["dayType"]="NONE";
    let amount=0;
    let reason="≤8h away from home base";
    if (awayHours>=24-1e-6) { dayType="FULL"; amount=rate?.full_day_eur||0; reason="full day away from home base"; }
    else if (awayHours>8) { dayType="HALF"; amount=rate?.eight_plus_eur||0; reason=">8h away from home base"; }
    if (!rate && dayType!=="NONE") reason += " — rate not found";
    const breakfast=!!breakfastByDate[date] && amount>0 && !!rate;
    if (breakfast && rate) { amount=Math.max(0,amount-0.2*rate.full_day_eur); reason += " + breakfast −20%"; }
    items.push({
      date,
      startUtc:isoMinute(first.start), endUtc:isoMinute(last.end), awayHours,
      from:first.from, to:last.to, rateLocation:rateLoc,
      dayType, perDiemEUR:amount, breakfastApplied:breakfast, reason,
    });
  }
  return {items,warnings};
}

// Lightweight regression tests for the agreed rules.
(function runSelfTests(){
  try {
    const sampleRates:Rate[]=[
      {country:"Germany",city:"Hannover",full_day_eur:50,eight_plus_eur:25},
      {country:"Italy",city:"Olbia",full_day_eur:60,eight_plus_eur:30},
      {country:"Spain",city:"Palma",full_day_eur:70,eight_plus_eur:35},
      {country:"France",city:"Paris",full_day_eur:65,eight_plus_eur:32.5},
    ];
    const homes=[{country:"Germany",city:"Berlin"},{country:"Poland",city:"Warsaw"}];
    const legs19:Leg[]=[
      {id:"1",startUtc:"2026-08-19T08:00",endUtc:"2026-08-19T09:40",from:homes[0],to:{country:"France",city:"Paris"}},
      {id:"2",startUtc:"2026-08-19T11:00",endUtc:"2026-08-19T12:40",from:{country:"France",city:"Paris"},to:{country:"Italy",city:"Olbia"}},
      {id:"3",startUtc:"2026-08-20T08:10",endUtc:"2026-08-20T11:10",from:{country:"Italy",city:"Olbia"},to:{country:"Greece",city:"Athens"}},
      {id:"4",startUtc:"2026-08-20T11:50",endUtc:"2026-08-20T13:55",from:{country:"Greece",city:"Athens"},to:{country:"Spain",city:"Palma"}},
      {id:"5",startUtc:"2026-08-21T08:00",endUtc:"2026-08-21T17:00",from:{country:"Spain",city:"Palma"},to:homes[0]},
    ];
    const t=buildDailyPerDiems(legs19,sampleRates,homes,{}).items;
    console.assert(t[0]?.rateLocation.city==="Olbia","19 Aug should use Olbia");
    console.assert(t[1]?.rateLocation.city==="Palma","20 Aug should use Palma");
    console.assert(t[1]?.from.city==="Olbia" && t[1]?.to.city==="Palma","movement day should be Olbia→Palma");
    console.assert(t[2]?.rateLocation.city==="Palma","return day should use last non-home location, not BER");

    const fabianHomes=[{country:"Germany",city:"Berlin"}];
    const fabianRates:Rate[]=[
      {country:"France",city:"Paris",full_day_eur:58,eight_plus_eur:39},
      {country:"Germany",city:"Other",full_day_eur:28,eight_plus_eur:14},
    ];
    const fabianReturn:Leg[]=[
      {id:"f1",startUtc:"2026-09-28T08:00",endUtc:"2026-09-28T10:00",from:fabianHomes[0],to:{country:"France",city:"Paris"},movementType:"FLIGHT",source:"ICS"},
      {id:"f2",startUtc:"2026-09-29T08:00",endUtc:"2026-09-29T11:25",from:{country:"France",city:"Paris"},to:{country:"Germany",city:""},movementType:"FLIGHT",source:"ICS"},
    ];
    const fabian=buildDailyPerDiems(fabianReturn,fabianRates,fabianHomes,{}).items;
    const fabianLast=fabian.find(x=>x.date==="2026-09-29");
    console.assert(fabianLast?.rateLocation.country==="France" && fabianLast?.rateLocation.city==="Paris","Paris -> home-country return day must keep France/Paris rate");

    // Multi-base regression:
    // FL3XX arrival contains only "Poland" (city not resolved), but the next
    // movement departs from exact secondary base Warsaw. 1-4 September must
    // NOT become full per-diem days in Warsaw.
    const multiBaseRates:Rate[]=[
      {country:"France",city:"Paris",full_day_eur:58,eight_plus_eur:39},
      {country:"Poland",city:"Warsaw",full_day_eur:40,eight_plus_eur:27},
      {country:"Poland",city:"Other",full_day_eur:40,eight_plus_eur:27},
      {country:"Spain",city:"Madrid",full_day_eur:50,eight_plus_eur:33},
    ];
    const multiBaseLegs:Leg[]=[
      {id:"mb1",startUtc:"2026-08-31T08:00",endUtc:"2026-08-31T12:20",from:{country:"France",city:"Paris"},to:{country:"Poland",city:""},movementType:"FLIGHT",source:"ICS"},
      {id:"mb2",startUtc:"2026-09-05T07:00",endUtc:"2026-09-05T16:30",from:{country:"Poland",city:""},to:{country:"Germany",city:"Berlin"},movementType:"FLIGHT",source:"ICS"},
      {id:"mb3",startUtc:"2026-09-08T14:20",endUtc:"2026-09-08T18:00",from:{country:"Poland",city:"Warsaw"},to:{country:"France",city:"Paris"},movementType:"FLIGHT",source:"ICS"},
    ];
    const multiBase=buildDailyPerDiems(multiBaseLegs,multiBaseRates,homes,{}).items;
    console.assert(!multiBase.some(x=>x.date>="2026-09-01" && x.date<="2026-09-04"),"Secondary home base WAW must not generate per diem on stationary days");
    const mbReturn=multiBase.find(x=>x.date==="2026-08-31");
    console.assert(mbReturn?.rateLocation.city==="Paris","Return to inferred WAW home base must keep Paris return-day rate");

    const concreteAway:Leg[]=[
      {id:"ca1",startUtc:"2026-09-22T06:35",endUtc:"2026-09-22T10:00",from:{country:"Poland",city:"Warsaw"},to:{country:"Poland",city:"Wroclaw"},movementType:"FLIGHT",source:"ICS"},
      {id:"ca2",startUtc:"2026-09-23T12:00",endUtc:"2026-09-23T17:45",from:{country:"Poland",city:"Wroclaw"},to:{country:"Poland",city:"Warsaw"},movementType:"FLIGHT",source:"ICS"},
    ];
    const concreteNormalized=normalizeHomeBaseContinuity(concreteAway,homes);
    console.assert(concreteNormalized[0]?.to.city==="Wroclaw","Concrete city Wroclaw must never be inferred as Warsaw home base");
    console.assert(new Set(t.map(x=>x.date)).size===t.length,"only one per-diem result per date");

    const icsFlight=`BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260909T100000Z\nDTEND:20260909T120500Z\nLOCATION:LFTH TLN Hyeres Le Palyvestre\\, France\\n\\nLEMG AGP Malaga Costa del Sol\\, Spain\nSUMMARY:Ferry Flight  LFTH-LEMG [D-BEKP]\nEND:VEVENT\nEND:VCALENDAR`;
    const icsTrv=`BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260909T080000Z\nDTEND:20260909T093000Z\nSUMMARY:TRV\nEND:VEVENT\nEND:VCALENDAR`;
    const icsOn=`BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20260909\nDTEND;VALUE=DATE:20260910\nSUMMARY:ON\nEND:VEVENT\nEND:VCALENDAR`;
    const importedEvents=[...parseIcsCalendar(icsTrv,sampleRates),...parseIcsCalendar(icsFlight,sampleRates),...parseIcsCalendar(icsOn,sampleRates)];
    console.assert(importedEvents.some(e=>e.kind==="FLIGHT" && e.fromIcao==="LFTH" && e.toIcao==="LEMG"),"ICS flight route should parse");
    console.assert(importedEvents.some(e=>e.kind==="ON"),"ICS ON event should be recognized");
    const imported=buildLegsFromIcs(importedEvents,{country:"Poland",city:"Warsaw"});
    console.assert(imported.stats.on===1,"ON should be counted but ignored as a movement");
    console.assert(imported.legs.some(l=>l.movementType==="TRV" && l.from.city==="Warsaw"),"leading TRV should start at preferred home");
    console.assert(isValidFl3xxFeedUrl("https://app.fl3xx.com/api/external/ical/personSchedules/123456.ics"),"FL3XX person schedule URL should be accepted");
    console.assert(!isValidFl3xxFeedUrl("https://example.com/api/external/ical/personSchedules/409479.ics"),"non-FL3XX feed URL should be rejected");
    console.assert(DEFAULT_FL3XX_PROXY_URL.startsWith("https://") && DEFAULT_FL3XX_PROXY_URL.includes("workers.dev"),"default FL3XX proxy URL should be configured");
    console.assert(monthDateBounds("2028-02").to==="2028-02-29","month bounds should cover full leap February");
    console.assert(eventOverlapsDateRange({kind:"FLIGHT",summary:"",startUtc:"2026-08-31T23:00",endUtc:"2026-09-01T01:00",locationText:""},"2026-08-01","2026-08-31"),"date range should include overlapping events");
    const ctx=expandedContextRange("2026-08-01","2026-08-31",7);
    console.assert(ctx.from==="2026-07-25" && ctx.to==="2026-09-07","sync context should extend seven days around selected range");
    const manualKeep:Leg={id:"m",startUtc:"2026-09-10T08:00",endUtc:"2026-09-10T09:00",from:homes[1],to:{country:"France",city:"Paris"},movementType:"MANUAL",source:"MANUAL"};
    const oldIcs:Leg={id:"old",startUtc:"2026-09-10T10:00",endUtc:"2026-09-10T11:00",from:{country:"France",city:"Paris"},to:{country:"Italy",city:"Olbia"},movementType:"FLIGHT",source:"ICS"};
    const outsideIcs:Leg={id:"outside",startUtc:"2026-10-02T10:00",endUtc:"2026-10-02T11:00",from:homes[1],to:{country:"France",city:"Paris"},movementType:"FLIGHT",source:"ICS"};
    const freshIcs:Leg={id:"fresh",startUtc:"2026-09-10T12:00",endUtc:"2026-09-10T13:00",from:{country:"Italy",city:"Olbia"},to:homes[1],movementType:"FLIGHT",source:"ICS"};
    const replaced=replaceImportedLegsForRange([manualKeep,oldIcs,outsideIcs],[freshIcs],"2026-09-01","2026-09-30");
    console.assert(replaced.some(l=>l.id==="m"),"refresh should preserve manual legs");
    console.assert(!replaced.some(l=>l.id==="old") && replaced.some(l=>l.id==="fresh"),"refresh should replace ICS legs inside selected range");
    console.assert(replaced.some(l=>l.id==="outside"),"refresh should preserve ICS legs outside selected range");
    const tripStats=summarizeTrips([manualKeep,freshIcs],homes);
    console.assert(tripStats.closed===1 && tripStats.open===0,"trip summary should recognize a closed trip");
  } catch {}
})();


type AdminPilotStatus = {
  personScheduleId:string;
  employeeId:string;
  displayName:string;
  autoSyncEnabled:boolean;
  lastAttemptAt:string;
  lastSuccessAt:string;
  lastError:string;
  failureCount:number;
  archiveCount:number;
  archiveFrom:string;
  archiveTo:string;
  liveCount:number;
  liveFrom:string;
  liveTo:string;
  liveUpdatedAt:string;
  calendarLastSyncAt:string;
  latestSyncLog:string;
};
type AdminFleetData = {
  generatedAt:string;
  summary:{pilots:number;autoSyncOn:number;withErrors:number;stale:number};
  pilots:AdminPilotStatus[];
};

export default function App(){
  const [rates,setRates]=useState<Rate[]>(emptyRates);
  const [ratesStatus,setRatesStatus]=useState<"idle"|"loading"|"loaded"|"error">("idle");
  const [ratesYear,setRatesYear]=useState<number|null>(2025);
  const ccMap=useMemo(()=>buildCountryCityMap(rates),[rates]);
  const allCountries=useMemo(()=>countryListFromMap(ccMap),[ccMap]);
  const cityList=(c:string)=>citiesFor(ccMap,c);

  const [employees,setEmployees]=useState<Employee[]>(defaultEmployees);
  const [selectedEmpId,setSelectedEmpId]=useState(defaultEmployees[0].id);
  const selectedEmp=employees.find(e=>e.id===selectedEmpId)||null;
  const pilotProfileComplete=isCompleteEmployee(selectedEmp);
  const [employeesHydrated,setEmployeesHydrated]=useState(false);
  const [empPanelOpen,setEmpPanelOpen]=useState(false);
  const [empForm,setEmpForm]=useState<Employee>({id:"",name:"",basePrimary:{country:"Germany",city:"Berlin"},baseSecondary:{country:"Poland",city:"Warsaw"}});
  const [month,setMonth]=useState(()=>defaultReportMonth());
  const selectedYear=Number(month.slice(0,4));
  const initialImportRange=monthDateBounds(month);
  const [fl3xxFromDate,setFl3xxFromDate]=useState(initialImportRange.from);
  const [fl3xxToDate,setFl3xxToDate]=useState(initialImportRange.to);

  const makeDefaultLeg=():Leg=>{
    const id=makeId();
    const d=new Date(); const ds=isoDate(d);
    const base=selectedEmp?.basePrimary||{country:"Germany",city:"Berlin"};
    return {id,startUtc:`${ds}T00:00`,endUtc:`${ds}T23:59`,from:{...base},to:{...base},movementType:"MANUAL",source:"MANUAL"};
  };
  const [legs,setLegs]=useState<Leg[]>([makeDefaultLeg()]);
  const [breakfastByDate,setBreakfastByDate]=useState<Record<string,boolean>>({});
  const [icsImportStatus,setIcsImportStatus]=useState("");
  const [fl3xxProxyUrl,setFl3xxProxyUrl]=useState(DEFAULT_FL3XX_PROXY_URL);
  const [fl3xxFeedUrl,setFl3xxFeedUrl]=useState("");
  const [fl3xxUser,setFl3xxUser]=useState("");
  const [fl3xxPassword,setFl3xxPassword]=useState("");
  const [fl3xxSyncing,setFl3xxSyncing]=useState(false);
  const [historicalIcsImporting,setHistoricalIcsImporting]=useState(false);
  const [fl3xxPanelOpen,setFl3xxPanelOpen]=useState(false);
  const [lastSyncAt,setLastSyncAt]=useState<string>("");
  const [lastServerSyncAt,setLastServerSyncAt]=useState<string>("");
  const [fl3xxArchive,setFl3xxArchive]=useState<Leg[]>([]);
  const [hiddenIcsKeys,setHiddenIcsKeys]=useState<string[]>([]);
  const [lastHiddenKey,setLastHiddenKey]=useState<string>("");
  const [feedCoverage,setFeedCoverage]=useState<{from:string;to:string}|null>(null);
  const [liveTimedCoverage,setLiveTimedCoverage]=useState<{from:string;to:string}|null>(null);
  const [serverArchiveCoverage,setServerArchiveCoverage]=useState<{from:string;to:string}|null>(null);
  const [serverArchiveCount,setServerArchiveCount]=useState<number>(0);
  const [serverArchiveMode,setServerArchiveMode]=useState(false);
  const [calendarFeedUrl,setCalendarFeedUrl]=useState("");
  const [calendarFeedLoading,setCalendarFeedLoading]=useState(false);
  const [d1BackupLoading,setD1BackupLoading]=useState(false);
  const [autoSyncLoading,setAutoSyncLoading]=useState(false);
  const [autoSyncEnabled,setAutoSyncEnabled]=useState<boolean|null>(null);
  const [autoSyncLastSuccess,setAutoSyncLastSuccess]=useState("");
  const [autoSyncLastError,setAutoSyncLastError]=useState("");
  const [adminPanelOpen,setAdminPanelOpen]=useState(false);
  const [adminKey,setAdminKey]=useState("");
  const [adminLoading,setAdminLoading]=useState(false);
  const [adminError,setAdminError]=useState("");
  const [adminFleet,setAdminFleet]=useState<AdminFleetData|null>(null);
  const [onboardingOpen,setOnboardingOpen]=useState(false);
  const [onboardingComplete,setOnboardingComplete]=useState(false);
  const [onboardingHydrated,setOnboardingHydrated]=useState(false);
  const [rawFeedText,setRawFeedText]=useState("");
  const [rawDiag,setRawDiag]=useState<RawIcsDiagnostics|null>(null);
  const previewRef=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const bounds=monthDateBounds(month);
    setFl3xxFromDate(bounds.from);
    setFl3xxToDate(bounds.to);
  },[month]);

  useEffect(()=>{
    let cancelled=false;
    (async()=>{
      setRatesStatus("loading");

      // Use a cached table only when it belongs to the currently selected year.
      try{
        const cachedYear=Number(localStorage.getItem(LS_RATES_YEAR_KEY)||"");
        const raw=localStorage.getItem(LS_RATES_KEY);
        if(raw && cachedYear===selectedYear){
          const arr=JSON.parse(raw);
          if(Array.isArray(arr)&&arr.length){
            if(!cancelled){setRates(arr);setRatesYear(cachedYear);setRatesStatus("loaded");}
            return;
          }
        }
      }catch{}

      // Automatically load public/per_diem_YYYY.json for the selected report year.
      for(const url of rateCandidatesForYear(selectedYear)){
        try{
          const res=await fetch(url,{cache:"no-store"});
          if(!res.ok) continue;
          const payload=await res.json();
          const cleaned=normalizeRates(payload);
          if(cleaned.length && !cancelled){
            const fileYear=Number(payload?.year)||selectedYear;
            setRates(cleaned);
            setRatesYear(fileYear);
            setRatesStatus("loaded");
            try{
              localStorage.setItem(LS_RATES_KEY,JSON.stringify(cleaned));
              localStorage.setItem(LS_RATES_YEAR_KEY,String(fileYear));
            }catch{}
            return;
          }
        }catch{}
      }

      if(!cancelled){
        setRates([]);
        setRatesYear(null);
        setRatesStatus("error");
      }
    })();
    return()=>{cancelled=true};
  },[selectedYear]);

  useEffect(()=>{
    try{
      const raw=localStorage.getItem(LS_EMPLOYEES_KEY);
      if(raw){
        const arr=JSON.parse(raw);
        if(Array.isArray(arr)&&arr.length){
          const loaded:Employee[]=arr.filter((e:any)=>e&&typeof e.id==="string"&&typeof e.name==="string");
          const hasRealProfile=loaded.some(e=>isCompleteEmployee(e));
          const cleaned=hasRealProfile ? loaded.filter(e=>!isPlaceholderEmployee(e)) : loaded;
          if(cleaned.length){
            setEmployees(cleaned);
            if(!cleaned.some(e=>e.id===selectedEmpId)) setSelectedEmpId(cleaned[0].id);
          }
        }
      }
    }catch{}
    finally{ setEmployeesHydrated(true); }
  },[]);
  useEffect(()=>{try{localStorage.setItem(LS_EMPLOYEES_KEY,JSON.stringify(employees));}catch{}},[employees]);
  useEffect(()=>{
    if(employeesHydrated && !pilotProfileComplete) setEmpPanelOpen(true);
  },[employeesHydrated,pilotProfileComplete]);
  useEffect(()=>{
    setCalendarFeedUrl("");
    setAutoSyncEnabled(null);
    setAutoSyncLastSuccess("");
    setAutoSyncLastError("");
  },[selectedEmpId]);

  useEffect(()=>{
    setOnboardingHydrated(false);
    try{
      const done=localStorage.getItem(`${LS_ONBOARDING_KEY}:${selectedEmpId}`)==="1";
      setOnboardingComplete(done);
    }catch{
      setOnboardingComplete(false);
    }finally{
      setOnboardingHydrated(true);
    }
  },[selectedEmpId]);

  useEffect(()=>{
    if(employeesHydrated && onboardingHydrated && !onboardingComplete){
      setOnboardingOpen(true);
    }
  },[employeesHydrated,onboardingHydrated,onboardingComplete,selectedEmpId]);
  useEffect(()=>{
    try{
      let tripLegs:Leg[]=[];
      const raw=localStorage.getItem(LS_TRIPS_KEY);
      if(raw){
        const p=JSON.parse(raw);
        if(Array.isArray(p.legs)) tripLegs=p.legs;
        if(p.breakfastByDate&&typeof p.breakfastByDate==="object") setBreakfastByDate(p.breakfastByDate);
      }

      let archive:Leg[]=[];
      const archiveRaw=localStorage.getItem(LS_FL3XX_ARCHIVE_KEY);
      if(archiveRaw){
        const parsed=JSON.parse(archiveRaw);
        if(Array.isArray(parsed)) archive=parsed.filter((l:any)=>l&&l.source==="ICS");
      }

      const hiddenRaw=localStorage.getItem(LS_FL3XX_HIDDEN_KEY);
      if(hiddenRaw){
        const parsed=JSON.parse(hiddenRaw);
        if(Array.isArray(parsed)) setHiddenIcsKeys(parsed.filter((x:any)=>typeof x==="string"));
      }

      // Recovery/migration: ALWAYS merge any older FL3XX/ICS movements still present
      // in per_diem_trips_v2 into the archive. This protects historical legs that
      // were imported before the dedicated archive existed.
      const legacyIcs=tripLegs.filter(l=>l.source==="ICS");
      if(legacyIcs.length){
        const seen=new Set<string>();
        archive=[...archive,...legacyIcs]
          .filter(l=>{const k=legKey(l);if(seen.has(k))return false;seen.add(k);return true;})
          .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
        localStorage.setItem(LS_FL3XX_ARCHIVE_KEY,JSON.stringify(archive));
      }

      setFl3xxArchive(archive);
      if(tripLegs.length){
        const combined=combineManualWithArchive(tripLegs,archive);
        setLegs(combined.length?combined:tripLegs);
      } else if(archive.length) {
        setLegs(archive);
      }
    }catch{}
  },[]);
  useEffect(()=>{try{localStorage.setItem(LS_TRIPS_KEY,JSON.stringify({legs,breakfastByDate}));}catch{}},[legs,breakfastByDate]);
  useEffect(()=>{
    try {
      const raw=localStorage.getItem(LS_FL3XX_SETTINGS_KEY);
      if(raw){
        const v=JSON.parse(raw);
        if(typeof v?.proxyUrl==="string" && v.proxyUrl.trim()) setFl3xxProxyUrl(v.proxyUrl);
        if(typeof v?.feedUrl==="string") setFl3xxFeedUrl(v.feedUrl);
        if(typeof v?.user==="string") setFl3xxUser(v.user);
      }
    } catch {}
  },[]);
  useEffect(()=>{
    try { localStorage.setItem(LS_FL3XX_SETTINGS_KEY, JSON.stringify({proxyUrl:fl3xxProxyUrl,feedUrl:fl3xxFeedUrl,user:fl3xxUser})); } catch {}
  },[fl3xxProxyUrl,fl3xxFeedUrl,fl3xxUser]);

  function onUploadRatesFile(file:File){const r=new FileReader();r.onload=()=>{try{const text=String(r.result||"");const parsed=/^\s*[\[{]/.test(text)?normalizeRates(JSON.parse(text)):parseCSV(text);const m=file.name.match(/(20\d{2})/);const yr=m?Number(m[1]):null;setRates(parsed);setRatesYear(yr);setRatesStatus("loaded");try{localStorage.setItem(LS_RATES_KEY,JSON.stringify(parsed));if(yr)localStorage.setItem(LS_RATES_YEAR_KEY,String(yr));else localStorage.removeItem(LS_RATES_YEAR_KEY);}catch{}}catch{alert("Failed to parse rates file");}};r.readAsText(file);}
  function openPilotProfileEditor(){
    if(pilotProfileComplete && selectedEmp){
      setEmpForm({
        id:selectedEmp.id,
        name:selectedEmp.name,
        basePrimary:{...selectedEmp.basePrimary},
        baseSecondary:{...selectedEmp.baseSecondary},
      });
    } else {
      setEmpForm({
        id:"",
        name:"",
        basePrimary:selectedEmp?.basePrimary ? {...selectedEmp.basePrimary} : {country:"Germany",city:"Berlin"},
        baseSecondary:selectedEmp?.baseSecondary ? {...selectedEmp.baseSecondary} : {country:"Poland",city:"Warsaw"},
      });
    }
    setEmpPanelOpen(true);
  }

  function requirePilotProfile(action:string){
    if(pilotProfileComplete) return true;
    openPilotProfileEditor();
    setIcsImportStatus(`Complete the pilot profile before ${action}.`);
    try{window.scrollTo({top:0,behavior:"smooth"});}catch{}
    return false;
  }

  function addOrUpdateEmployee(){
    const id=empForm.id.toUpperCase().trim();
    const name=empForm.name.trim();
    const primaryCountry=empForm.basePrimary.country.trim();
    const primaryCity=empForm.basePrimary.city.trim();

    if(!/^[A-Z]{3}$/.test(id)){alert("Employee ID must be exactly 3 letters.");return;}
    if(name.length<2 || name.toLowerCase()==="default pilot"){alert("Enter the pilot's name.");return;}
    if(!primaryCountry || !primaryCity){alert("Primary Base country and city are required.");return;}

    const entry:Employee={
      ...empForm,
      id,
      name,
      basePrimary:{country:primaryCountry,city:primaryCity},
      baseSecondary:{
        country:empForm.baseSecondary.country.trim(),
        city:empForm.baseSecondary.city.trim(),
      },
    };

    setEmployees(prev=>{
      const withoutPlaceholder=prev.filter(e=>!isPlaceholderEmployee(e));
      const n=withoutPlaceholder.some(e=>e.id===id)
        ? withoutPlaceholder.map(e=>e.id===id?entry:e)
        : [...withoutPlaceholder,entry];
      return n.sort((a,b)=>a.id.localeCompare(b.id));
    });
    setSelectedEmpId(id);
    setCalendarFeedUrl("");
    setEmpPanelOpen(false);
    setIcsImportStatus(`Pilot profile ${id} — ${name} saved.`);
  }
  function exportEmployeesJSON(){const blob=new Blob([JSON.stringify(employees,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="employees.json";a.click();URL.revokeObjectURL(url);}
  function onImportEmployeesFile(file:File){const r=new FileReader();r.onload=()=>{try{const arr=JSON.parse(String(r.result||""));if(!Array.isArray(arr))throw 0;const cleaned:Employee[]=arr.filter((e:any)=>/^[A-Z]{3}$/.test(String(e?.id||"").toUpperCase())).map((e:any)=>({id:String(e.id).toUpperCase(),name:String(e.name||e.id),basePrimary:{country:String(e?.basePrimary?.country||""),city:String(e?.basePrimary?.city||"")},baseSecondary:{country:String(e?.baseSecondary?.country||""),city:String(e?.baseSecondary?.city||"")}}));if(!cleaned.length)throw 0;setEmployees(cleaned);setSelectedEmpId(cleaned[0].id);}catch{alert("Invalid employees JSON");}};r.readAsText(file);}

  function mergeImportedLegs(importedLegs:Leg[]){
    setLegs(prev=>{
      const base=(prev.length===1 && looksLikePlaceholderLeg(prev[0])) ? [] : prev;
      const seen=new Set(base.map(legKey));
      const merged=[...base];
      for(const leg of importedLegs){
        const key=legKey(leg);
        if(!seen.has(key)){ seen.add(key); merged.push(leg); }
      }
      return merged.sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
    });
  }

  function saveHiddenIcsKeys(keys:string[]){
    setHiddenIcsKeys(keys);
    try{localStorage.setItem(LS_FL3XX_HIDDEN_KEY,JSON.stringify(keys));}catch{}
  }
  function hideIcsMovement(leg:Leg){
    const key=leg.movementType==="TRV"?trvHideKey(leg):legKey(leg);
    if(hiddenIcsKeys.includes(key)) return;
    const next=[...hiddenIcsKeys,key];
    saveHiddenIcsKeys(next);
    setLastHiddenKey(key);
  }
  function undoLastHide(){
    if(!lastHiddenKey) return;
    const next=hiddenIcsKeys.filter(k=>k!==lastHiddenKey);
    saveHiddenIcsKeys(next);
    setLastHiddenKey("");
  }
  function restoreAllHidden(){
    saveHiddenIcsKeys([]);
    setLastHiddenKey("");
  }

  function recoverLegacyTrips(){
    try{
      const raw=localStorage.getItem(LS_TRIPS_KEY);
      if(!raw){ alert("No legacy trip cache found in this browser."); return; }
      const parsed=JSON.parse(raw);
      const legacy:Array<Leg>=Array.isArray(parsed?.legs)?parsed.legs.filter((l:any)=>l&&l.source==="ICS"):[];
      if(!legacy.length){ alert("No older FL3XX movements found in the legacy trip cache."); return; }

      const seen=new Set<string>();
      const merged=[...fl3xxArchive,...legacy]
        .filter(l=>{const k=legKey(l);if(seen.has(k))return false;seen.add(k);return true;})
        .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());

      const added=Math.max(0,merged.length-fl3xxArchive.length);
      saveFl3xxArchive(merged);
      setLegs(prev=>combineManualWithArchive(prev,merged));
      setIcsImportStatus(`Legacy recovery checked ${legacy.length} FL3XX movement(s); ${added} movement(s) restored to the archive.`);
      if(added===0) alert("Legacy cache checked, but it contained no additional FL3XX movements.");
    }catch{
      alert("Could not read the legacy trip cache.");
    }
  }

  function saveFl3xxArchive(archive:Leg[]){
    setFl3xxArchive(archive);
    try{localStorage.setItem(LS_FL3XX_ARCHIVE_KEY,JSON.stringify(archive));}catch{}
  }
  function exportFl3xxArchive(){
    const payload={version:1,exportedAt:new Date().toISOString(),movements:fl3xxArchive};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;
    a.download=`fl3xx_archive_${selectedEmp?.id||"EMP"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  function onImportFl3xxArchive(file:File){
    const r=new FileReader();
    r.onload=()=>{
      try{
        const parsed=JSON.parse(String(r.result||""));
        const arr=Array.isArray(parsed)?parsed:parsed?.movements;
        if(!Array.isArray(arr)) throw new Error("Invalid archive");
        const cleaned:Leg[]=arr.filter((l:any)=>l&&l.startUtc&&l.endUtc&&l.from&&l.to).map((l:any)=>({...l,source:"ICS"}));
        const seen=new Set<string>();
        const merged=[...fl3xxArchive,...cleaned].filter(l=>{const k=legKey(l);if(seen.has(k))return false;seen.add(k);return true;})
          .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
        saveFl3xxArchive(merged);
        setLegs(prev=>combineManualWithArchive(prev,merged));
        setIcsImportStatus(`Archive restored: ${cleaned.length} movement(s) read, ${merged.length} stored in total.`);
      }catch{
        alert("Invalid FL3XX archive file.");
      }
    };
    r.readAsText(file);
  }

  function downloadRawFl3xxFeed(){
    if(!rawFeedText){ alert("Refresh FL3XX first so the raw feed is available."); return; }
    const blob=new Blob([rawFeedText],{type:"text/calendar;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;
    a.download=`fl3xx_archive_response_${fl3xxFromDate}_${fl3xxToDate}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function ensurePersonalCalendarFeed(){
    if(!requirePilotProfile("creating a personal calendar feed")) return;
    const proxy=fl3xxProxyUrl.trim();
    const feed=fl3xxFeedUrl.trim();
    const user=fl3xxUser.trim();

    if(!proxy){ alert("Enter the FL3XX proxy URL first."); setFl3xxPanelOpen(true); return; }
    if(!isValidFl3xxFeedUrl(feed)){ alert("Enter a valid FL3XX personSchedules .ics URL."); setFl3xxPanelOpen(true); return; }
    if(!user || !fl3xxPassword){ alert("Enter your FL3XX User ID and Password first."); setFl3xxPanelOpen(true); return; }

    setCalendarFeedLoading(true);
    try{
      const res=await fetch(proxy,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          action:"calendarFeed",
          feedUrl:feed,
          username:user,
          password:fl3xxPassword,
          displayName:selectedEmp?.name || user.split("@")[0] || "Windrose FL3XX",
          employeeId:selectedEmp?.id || "",
        }),
      });
      const body=await res.text();
      let payload:any=null;
      try{ payload=JSON.parse(body); }catch{}
      if(!res.ok) throw new Error(payload?.error || `Calendar feed setup failed (${res.status}).`);

      const url=String(payload?.calendarUrl||"");
      if(!url) throw new Error("Worker did not return a calendar feed URL.");
      setCalendarFeedUrl(url);
      if(payload?.lastSyncAt) setLastServerSyncAt(String(payload.lastSyncAt));
      if(payload?.archiveCount!=null) setServerArchiveCount(Number(payload.archiveCount||0));
      const af=String(payload?.archiveTimedFrom||"");
      const at=String(payload?.archiveTimedTo||"");
      if(af&&at) setServerArchiveCoverage({from:af,to:at});
      setIcsImportStatus("Personal D1 calendar feed is ready.");
    }catch(err:any){
      const msg=err?.message || "Could not create personal calendar feed.";
      setIcsImportStatus(msg);
      alert(msg);
    }finally{
      setCalendarFeedLoading(false);
    }
  }

  async function copyCalendarFeedUrl(){
    if(!calendarFeedUrl) return;
    try{
      await navigator.clipboard.writeText(calendarFeedUrl);
      setIcsImportStatus("Calendar subscription link copied.");
    }catch{
      prompt("Copy this calendar URL:",calendarFeedUrl);
    }
  }

  function appleCalendarUrl(){
    return calendarFeedUrl.replace(/^https:/i,"webcal:");
  }

  function applyAutoSyncStatus(payload:any){
    const status=payload?.status||payload||{};
    setAutoSyncEnabled(Boolean(status?.enabled));
    setAutoSyncLastSuccess(String(status?.lastSuccessAt||""));
    setAutoSyncLastError(String(status?.lastError||""));
  }

  async function callAutoSyncAction(action:"enableAutoSync"|"autoSyncStatus"|"disableAutoSync"){
    if(!requirePilotProfile("managing automatic FL3XX sync")) return;

    const proxy=fl3xxProxyUrl.trim();
    const feed=fl3xxFeedUrl.trim();
    const user=fl3xxUser.trim();

    if(!proxy){ alert("Enter the FL3XX proxy URL first."); setFl3xxPanelOpen(true); return; }
    if(!isValidFl3xxFeedUrl(feed)){ alert("Enter a valid FL3XX personSchedules .ics URL."); setFl3xxPanelOpen(true); return; }
    if(!user || !fl3xxPassword){ alert("Enter your FL3XX User ID and Password first."); setFl3xxPanelOpen(true); return; }

    if(action==="enableAutoSync"){
      const ok=confirm(
        "Enable automatic FL3XX sync?\\n\\nYour FL3XX calendar URL, User ID and Password will be stored encrypted in D1. The encryption key is stored separately as a Cloudflare Worker Secret. You can disable auto-sync at any time, which deletes the stored encrypted credentials."
      );
      if(!ok) return;
    }

    if(action==="disableAutoSync"){
      const ok=confirm(
        "Disable automatic FL3XX sync and permanently delete the stored encrypted FL3XX credentials for this pilot?"
      );
      if(!ok) return;
    }

    setAutoSyncLoading(true);
    try{
      const res=await fetch(proxy,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          action,
          feedUrl:feed,
          username:user,
          password:fl3xxPassword,
          displayName:selectedEmp?.name || user.split("@")[0] || "Windrose FL3XX",
          employeeId:selectedEmp?.id || "",
        }),
      });
      const raw=await res.text();
      let payload:any=null;
      try{payload=JSON.parse(raw);}catch{}
      if(!res.ok) throw new Error(payload?.error || `Automatic sync request failed (${res.status}).`);

      applyAutoSyncStatus(payload);
      if(action==="enableAutoSync"){
        setIcsImportStatus("Automatic FL3XX → D1 sync enabled. An immediate server sync completed.");
        if(payload?.status?.lastSuccessAt) setLastServerSyncAt(String(payload.status.lastSuccessAt));
      }else if(action==="disableAutoSync"){
        setIcsImportStatus("Automatic sync disabled and stored encrypted FL3XX credentials deleted.");
      }else{
        setIcsImportStatus(payload?.status?.enabled ? "Automatic sync is enabled." : "Automatic sync is not enabled.");
      }
    }catch(err:any){
      const msg=err?.message || "Could not manage automatic sync.";
      setIcsImportStatus(msg);
      alert(msg);
    }finally{
      setAutoSyncLoading(false);
    }
  }

  function adminSyncAgeClass(value:string){
    if(!value) return "unknown";
    const t=Date.parse(value);
    if(!Number.isFinite(t)) return "unknown";
    const age=Date.now()-t;
    if(age<=4*60*60*1000) return "fresh";
    if(age<=8*60*60*1000) return "watch";
    return "stale";
  }

  async function loadFleetAdmin(){
    const proxy=fl3xxProxyUrl.trim();
    if(!proxy){ setAdminError("FL3XX proxy URL is missing."); return; }
    if(!adminKey.trim()){ setAdminError("Enter the Fleet Admin key."); return; }

    setAdminLoading(true);
    setAdminError("");
    try{
      const res=await fetch(proxy,{
        method:"POST",
        headers:{
          "Content-Type":"application/json",
          "X-Admin-Key":adminKey.trim(),
        },
        body:JSON.stringify({action:"adminFleetStatus"}),
      });
      const raw=await res.text();
      let payload:any=null;
      try{payload=JSON.parse(raw);}catch{}
      if(!res.ok) throw new Error(payload?.error || `Fleet status failed (${res.status}).`);
      setAdminFleet(payload as AdminFleetData);
    }catch(err:any){
      setAdminFleet(null);
      setAdminError(err?.message || "Could not load Fleet Admin status.");
    }finally{
      setAdminLoading(false);
    }
  }

  async function downloadPersonalD1Backup(){
    if(!requirePilotProfile("backing up the D1 archive")) return;

    const proxy=fl3xxProxyUrl.trim();
    const feed=fl3xxFeedUrl.trim();
    const user=fl3xxUser.trim();

    if(!proxy){ alert("Enter the FL3XX proxy URL first."); setFl3xxPanelOpen(true); return; }
    if(!isValidFl3xxFeedUrl(feed)){ alert("Enter a valid FL3XX personSchedules .ics URL."); setFl3xxPanelOpen(true); return; }
    if(!user || !fl3xxPassword){ alert("Enter your FL3XX User ID and Password first."); setFl3xxPanelOpen(true); return; }

    setD1BackupLoading(true);
    setIcsImportStatus("Preparing fresh D1 backup…");

    try{
      const res=await fetch(proxy,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          action:"exportD1Backup",
          feedUrl:feed,
          username:user,
          password:fl3xxPassword,
        }),
      });

      if(!res.ok){
        const body=await res.text();
        let payload:any=null;
        try{payload=JSON.parse(body);}catch{}
        throw new Error(payload?.error || `D1 backup failed (${res.status}).`);
      }

      const blob=await res.blob();
      const day=new Date().toISOString().slice(0,10);
      const filename=`fl3xx_d1_backup_${selectedEmp?.id||"EMP"}_${day}.json`;
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;
      a.download=filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setIcsImportStatus(`D1 backup downloaded: ${filename}. Credentials and private calendar token are not included.`);
    }catch(err:any){
      const msg=err?.message || "Could not export D1 backup.";
      setIcsImportStatus(msg);
      alert(msg);
    }finally{
      setD1BackupLoading(false);
    }
  }

  async function onImportHistoricalFl3xxIcs(file:File){
    if(!requirePilotProfile("importing historical FL3XX data")) return;
    const proxy=fl3xxProxyUrl.trim();
    const feed=fl3xxFeedUrl.trim();
    const user=fl3xxUser.trim();

    if(!proxy){ alert("Enter the FL3XX proxy URL first."); setFl3xxPanelOpen(true); return; }
    if(!isValidFl3xxFeedUrl(feed)){ alert("Enter a valid FL3XX personSchedules .ics URL."); setFl3xxPanelOpen(true); return; }
    if(!user || !fl3xxPassword){ alert("Enter your FL3XX User ID and Password first."); setFl3xxPanelOpen(true); return; }

    setHistoricalIcsImporting(true);
    setIcsImportStatus(`Importing historical FL3XX snapshot: ${file.name}…`);

    try{
      const archiveIcs=await file.text();
      if(!/BEGIN:VCALENDAR/i.test(archiveIcs)){
        throw new Error("Selected file is not a valid iCalendar (.ics) file.");
      }

      const res=await fetch(proxy,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          action:"importArchiveIcs",
          feedUrl:feed,
          username:user,
          password:fl3xxPassword,
          archiveIcs,
        }),
      });

      const body=await res.text();
      let payload:any=null;
      try{ payload=JSON.parse(body); }catch{}

      if(!res.ok){
        throw new Error(payload?.error || `Historical FL3XX import failed (${res.status}).`);
      }

      const added=Number(payload?.newlyAddedEvents||0);
      const processed=Number(payload?.processedCompletedEvents||0);
      const archiveCount=Number(payload?.archiveCount||0);
      const archiveFrom=String(payload?.archiveTimedFrom||"");
      const archiveTo=String(payload?.archiveTimedTo||"");

      setServerArchiveMode(true);
      setServerArchiveCount(archiveCount);
      if(archiveFrom&&archiveTo) setServerArchiveCoverage({from:archiveFrom,to:archiveTo});
      setLastServerSyncAt(new Date().toISOString());

      setIcsImportStatus(
        `Historical snapshot imported. ${processed} completed event(s) processed, ${added} new event(s) added to D1. Server archive now contains ${archiveCount} event(s).`
      );

      // Pull the merged D1 + live archive back into the report immediately.
      await syncFl3xxCalendar();
    }catch(err:any){
      console.error(err);
      const msg=err?.message || "Historical FL3XX snapshot import failed.";
      setIcsImportStatus(msg);
      alert(msg);
    }finally{
      setHistoricalIcsImporting(false);
    }
  }

  async function syncFl3xxCalendar(){
    if(!requirePilotProfile("syncing FL3XX")) return;
    const proxy=fl3xxProxyUrl.trim();
    const feed=fl3xxFeedUrl.trim();
    const user=fl3xxUser.trim();
    if(!proxy){ alert("Enter the FL3XX proxy URL first."); setFl3xxPanelOpen(true); return; }
    if(!isValidFl3xxFeedUrl(feed)){ alert("Enter a valid FL3XX personSchedules .ics URL."); setFl3xxPanelOpen(true); return; }
    if(!user || !fl3xxPassword){ alert("Enter your FL3XX User ID and Password."); setFl3xxPanelOpen(true); return; }
    setFl3xxSyncing(true);
    setIcsImportStatus("Syncing FL3XX calendar…");
    try {
      const res=await fetch(proxy,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          feedUrl:feed,
          username:user,
          password:fl3xxPassword,
          fromDate:fl3xxFromDate,
          toDate:fl3xxToDate,
          contextDays:7,
        }),
      });

      const archiveMode=res.headers.get("X-FL3XX-Archive-Mode")==="d1";
      setServerArchiveMode(archiveMode);
      const liveFrom=res.headers.get("X-FL3XX-Live-Timed-From")||"";
      const liveTo=res.headers.get("X-FL3XX-Live-Timed-To")||"";
      setLiveTimedCoverage(liveFrom&&liveTo?{from:liveFrom,to:liveTo}:null);
      const archiveFrom=res.headers.get("X-FL3XX-Archive-Timed-From")||"";
      const archiveTo=res.headers.get("X-FL3XX-Archive-Timed-To")||"";
      setServerArchiveCoverage(archiveFrom&&archiveTo?{from:archiveFrom,to:archiveTo}:null);
      setServerArchiveCount(Number(res.headers.get("X-FL3XX-Archive-Count")||0));
      const serverSyncAt=res.headers.get("X-FL3XX-Sync-At")||"";
      if(serverSyncAt) setLastServerSyncAt(serverSyncAt);
      const autoEnabledHeader=res.headers.get("X-FL3XX-Auto-Sync-Enabled");
      if(autoEnabledHeader!==null) setAutoSyncEnabled(autoEnabledHeader==="1");
      const autoLastSuccess=res.headers.get("X-FL3XX-Auto-Sync-Last-Success")||"";
      if(autoLastSuccess) setAutoSyncLastSuccess(autoLastSuccess);
      const autoLastError=res.headers.get("X-FL3XX-Auto-Sync-Last-Error")||"";
      setAutoSyncLastError(autoLastError);

      const body=await res.text();
      if(!res.ok){
        let message=`FL3XX sync failed (${res.status}).`;
        try { const j=JSON.parse(body); if(j?.error) message += ` ${j.error}`; } catch {}
        throw new Error(message);
      }
      setRawFeedText(body);
      const diagnostics=inspectRawIcs(body,rates,fl3xxFromDate,fl3xxToDate);
      setRawDiag(diagnostics);

      const allEvents=parseIcsCalendar(body,rates);
      const coverage=eventFeedCoverage(allEvents);
      setFeedCoverage(coverage);

      // Keep a seven-day context on both sides of the requested range.
      // This lets TRV/flight chains crossing a month boundary remain connected.
      const context=expandedContextRange(fl3xxFromDate,fl3xxToDate,7);
      const contextEvents=allEvents.filter(e=>eventOverlapsDateRange(e,context.from,context.to));
      const result=buildLegsFromIcs(contextEvents,preferredProceedingHome(selectedEmp));

      let reportSourceLegs:Leg[]=[];

      if(archiveMode){
        // D1 + current FL3XX is authoritative. Do not let browser cache decide
        // which FL3XX movements appear in the report.
        const authoritative=result.legs.filter(l=>l.source==="ICS");
        setLegs(prev=>combineManualWithArchive(prev,authoritative));
        reportSourceLegs=authoritative;

        // Keep a non-destructive browser fallback only. It is never the source
        // of truth while D1 mode is active.
        const seen=new Set<string>();
        const fallback=[...fl3xxArchive,...authoritative]
          .filter(l=>{const k=legKey(l);if(seen.has(k))return false;seen.add(k);return true;})
          .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
        saveFl3xxArchive(fallback);
      } else {
        // Legacy fallback for a Worker without D1 support.
        let nextArchive=fl3xxArchive;
        const refreshWindow=coverage?rangeIntersection(context.from,context.to,coverage.from,coverage.to):null;
        if(refreshWindow){
          nextArchive=replaceImportedLegsForRange(fl3xxArchive,result.legs,refreshWindow.from,refreshWindow.to)
            .filter(l=>l.source==="ICS");
          saveFl3xxArchive(nextArchive);
          setLegs(prev=>combineManualWithArchive(prev,nextArchive));
        }
        reportSourceLegs=nextArchive;
      }

      const reportArchiveLegs=reportSourceLegs.filter(l=>legOverlapsDateRange(l,fl3xxFromDate,fl3xxToDate));
      const reportFlights=reportArchiveLegs.filter(l=>l.movementType==="FLIGHT").length;
      const reportTrv=reportArchiveLegs.filter(l=>l.movementType==="TRV").length;

      let details=`Report range contains ${reportFlights} flight(s), ${reportTrv} TRV proceeding(s).`;
      if(archiveMode){
        details+=` D1 archive active (${Number(res.headers.get("X-FL3XX-Archive-Count")||0)} stored event(s)).`;
        if(archiveFrom&&archiveTo) details+=` Archived timed coverage: ${archiveFrom} → ${archiveTo}.`;
        if(liveFrom&&liveTo) details+=` Current live FL3XX timed coverage: ${liveFrom} → ${liveTo}.`;
        const archivedThisSync=Number(res.headers.get("X-FL3XX-Archived-This-Sync")||0);
        if(archivedThisSync) details+=` ${archivedThisSync} completed event(s) checked into D1 on this refresh.`;
        if(archiveFrom && fl3xxFromDate<archiveFrom) details+=` The beginning of this report predates the server archive.`;
      } else {
        details+=` D1 archive is not active; using legacy live FL3XX/browser fallback mode.`;
      }
      const warningText=result.warnings.length ? ` ${result.warnings.join(" ")}` : "";
      setIcsImportStatus(details+warningText);
      setLastSyncAt(new Date().toLocaleString());

      // During first-run setup keep the pilot inside the onboarding guide.
      // Outside onboarding, jump directly to the calculation result as before.
      if(!onboardingOpen){
        requestAnimationFrame(()=>{
          requestAnimationFrame(()=>{
            previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        });
      }
    } catch(err:any) {
      console.error(err);
      const msg=err?.message || "FL3XX sync failed.";
      setIcsImportStatus(msg);
      alert(msg);
    } finally {
      setFl3xxSyncing(false);
    }
  }

  async function onImportIcsFiles(fileList:FileList|null){
    if(!fileList?.length) return;
    try{
      const texts=await Promise.all(Array.from(fileList).map(f=>f.text()));
      const events=texts.flatMap(text=>parseIcsCalendar(text,rates));
      const result=buildLegsFromIcs(events,preferredProceedingHome(selectedEmp));
      if(!result.legs.length){
        const msg=result.stats.on>0 && result.stats.flights===0 && result.stats.trv===0
          ? `No travel movements found. ${result.stats.on} ON event(s) were correctly ignored.`
          : "No importable FL3XX Flight/TRV movements found.";
        setIcsImportStatus(msg);
        alert(msg);
        return;
      }
      const seen=new Set<string>();
      const mergedArchive=[...fl3xxArchive,...result.legs].filter(l=>{const k=legKey(l);if(seen.has(k))return false;seen.add(k);return true;})
        .sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
      saveFl3xxArchive(mergedArchive);
      setLegs(prev=>combineManualWithArchive(prev,mergedArchive));
      const details=`Imported ${result.stats.flights} flight(s), ${result.stats.trv} TRV proceeding(s) into local archive. Ignored ${result.stats.on} ON event(s).`;
      const warningText=result.warnings.length ? ` ${result.warnings.join(" ")}` : "";
      setIcsImportStatus(details+warningText);
    }catch(err){
      console.error(err);
      setIcsImportStatus("ICS import failed.");
      alert("ICS import failed. Please use FL3XX/Apple .ics files.");
    }
  }

  function addLeg(){setLegs(l=>[...l,{...makeDefaultLeg(),movementType:"MANUAL",source:"MANUAL"}]);}
  function addNextLeg(){setLegs(l=>{const last=l[l.length-1];if(!last)return[makeDefaultLeg()];const id=makeId();const start=last.endUtc;const d=new Date(start+":00Z");const endUtc=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),23,59)).toISOString().slice(0,16);return[...l,{id,startUtc:start,endUtc,from:{...last.to},to:{...last.from},movementType:"MANUAL",source:"MANUAL"}];});}

  function addMissingTrvAfter(legId:string){
    setLegs(prev=>{
      const chronological=[...prev].sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
      const idx=chronological.findIndex(l=>l.id===legId);
      if(idx<0) return prev;

      const anchor=chronological[idx];
      const next=chronological[idx+1]||null;
      const home=preferredProceedingHome(selectedEmp);

      const from={...anchor.to};
      let to:Location;
      if(next && !sameLoc(anchor.to,next.from)) to={...next.from};
      else if(home) to={...home};
      else to={...anchor.from};

      const startMs=new Date(anchor.endUtc+":00Z").getTime();
      let endMs=startMs+90*60_000;

      if(next){
        const nextMs=new Date(next.startUtc+":00Z").getTime();
        if(nextMs>startMs+10*60_000){
          endMs=Math.min(endMs,nextMs-5*60_000);
        }
      }
      if(endMs<=startMs) endMs=startMs+60*60_000;

      const manualTrv:Leg={
        id:makeId(),
        startUtc:new Date(startMs).toISOString().slice(0,16),
        endUtc:new Date(endMs).toISOString().slice(0,16),
        from,
        to,
        movementType:"TRV",
        source:"MANUAL",
        label:"Manual TRV",
        trvDraft:true,
      };

      return [...prev,manualTrv].sort((a,b)=>new Date(a.startUtc+":00Z").getTime()-new Date(b.startUtc+":00Z").getTime());
    });

    setIcsImportStatus("Manual TRV added. Check the pre-filled route and UTC times, then adjust them if necessary.");
  }
  function editReportLeg(id:string, update:(l:Leg)=>Leg){
    setLegs(prev=>prev.map(l=>{
      if(l.id!==id) return l;
      const edited=update(l);
      return l.source==="ICS" && needsTrvReview(l)
        ? {...edited,trvImportKey:trvSourceKey(l)} : edited;
    }));
  }
  function confirmReportTrv(id:string){
    setLegs(prev=>prev.map(l=>l.id===id && needsTrvReview(l) && validTrvReview(l)?reviewedTrv(l):l));
  }
  function removeLeg(id:string){
    const target=legs.find(x=>x.id===id);
    if(!target) return;
    if(target.source==="ICS"){
      hideIcsMovement(target);
      return;
    }
    setLegs(prev=>prev.filter(x=>x.id!==id));
  }

  const homes=homeBasesFor(selectedEmp);

  const visibleLegs=useMemo(()=>activeReportLegs(legs,hiddenIcsKeys),[legs,hiddenIcsKeys]);
  const reportLegs=useMemo(
    ()=>visibleLegs.filter(l=>legOverlapsDateRange(l,fl3xxFromDate,fl3xxToDate)),
    [visibleLegs,fl3xxFromDate,fl3xxToDate]
  );

  const calcContextFrom=shiftIsoDate(fl3xxFromDate,-7);
  const calcLegs=useMemo(
    ()=>visibleLegs.filter(l=>l.endUtc.slice(0,10)>=calcContextFrom && l.startUtc.slice(0,10)<=fl3xxToDate),
    [visibleLegs,calcContextFrom,fl3xxToDate]
  );
  const pendingTrv=useMemo(()=>calcLegs.filter(needsTrvReview),[calcLegs]);
  const needsRouteReview=pendingTrv.length>0;
  const reportEditLegs=[...pendingTrv.filter(l=>!reportLegs.some(r=>r.id===l.id)),...reportLegs];
  const exportDisabledReason=!pilotProfileComplete?"Create pilot profile first":
    needsRouteReview?"Confirm the TRV routes in Trip Legs first.":undefined;
  const calcAll=useMemo(()=>needsRouteReview?{items:[],warnings:[]}:buildDailyPerDiems(calcLegs,rates,homes,breakfastByDate),[calcLegs,rates,selectedEmp,breakfastByDate,needsRouteReview]);
  const calc=useMemo(()=>({
    items:calcAll.items.filter(it=>it.date>=fl3xxFromDate && it.date<=fl3xxToDate),
    warnings:calcAll.warnings.filter(w=>!w.startsWith("Open trip:")),
  }),[calcAll,fl3xxFromDate,fl3xxToDate]);
  const totalEUR=calc.items.reduce((s,it)=>s+it.perDiemEUR,0);
  const tripSummary=useMemo(()=>summarizeTrips(calcLegs,homes),[calcLegs,selectedEmp]);
  const ratesYearMismatch=!!ratesYear && Number.isFinite(selectedYear) && selectedYear!==ratesYear;
  const monthLegs=reportLegs;
  const monthFlights=monthLegs.filter(l=>l.movementType==="FLIGHT").length;
  const monthTrv=monthLegs.filter(l=>l.movementType==="TRV").length;
  const monthManual=monthLegs.filter(l=>l.movementType==="MANUAL").length;
  const allBreakfastChecked=calc.items.length>0 && calc.items.every(it=>!!breakfastByDate[it.date]);
  function setBreakfastForAll(checked:boolean){
    setBreakfastByDate(prev=>{
      const next={...prev};
      for(const it of calc.items) next[it.date]=checked;
      return next;
    });
  }

  const bestSyncAt=autoSyncLastSuccess||lastServerSyncAt;
  const syncStatusLabel=autoSyncEnabled===true?"Auto-sync ON":autoSyncEnabled===false?"Auto-sync OFF":"Sync status unknown";

  const onboardingConnectionReady=pilotProfileComplete
    && isValidFl3xxFeedUrl(fl3xxFeedUrl.trim())
    && fl3xxUser.trim().length>0
    && Boolean(lastServerSyncAt||serverArchiveMode);
  const onboardingAutoSyncReady=autoSyncEnabled===true;
  const onboardingCalendarReady=Boolean(calendarFeedUrl);
  const onboardingSteps=[
    pilotProfileComplete,
    onboardingConnectionReady,
    onboardingAutoSyncReady,
    onboardingCalendarReady,
  ];
  const onboardingDoneCount=onboardingSteps.filter(Boolean).length;
  const onboardingReadyToFinish=onboardingSteps.every(Boolean);

  function finishOnboarding(){
    if(!onboardingReadyToFinish) return;
    try{localStorage.setItem(`${LS_ONBOARDING_KEY}:${selectedEmpId}`,"1");}catch{}
    setOnboardingComplete(true);
    setOnboardingOpen(false);
    setIcsImportStatus("Pilot setup complete. FL3XX, automatic D1 sync, and personal calendar are ready.");
  }

  function restartOnboarding(){
    try{localStorage.removeItem(`${LS_ONBOARDING_KEY}:${selectedEmpId}`);}catch{}
    setOnboardingComplete(false);
    setOnboardingOpen(true);
  }

  function exportCSV(){if(!requirePilotProfile("exporting CSV") || needsRouteReview)return;const rows:string[][]=[["date","start_utc","end_utc","from","to","rate_country","rate_city","day_type","away_hours","breakfast","per_diem_eur"]];for(const it of calc.items)rows.push([it.date,it.startUtc,it.endUtc,locLabel(it.from),locLabel(it.to),it.rateLocation.country,it.rateLocation.city,it.dayType,it.awayHours.toFixed(2),it.breakfastApplied?"yes":"no",it.perDiemEUR.toFixed(2)]);const blob=new Blob([toCSV(rows)],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`per_diem_${selectedEmp?.id||"EMP"}_${month}.csv`;a.click();URL.revokeObjectURL(url);}

  async function exportPDF(){
    if(!requirePilotProfile("exporting PDF") || needsRouteReview) return;
    try{
      // jsPDF is bundled by Vite at build time, so PDF export also works
      // reliably from GitHub Pages instead of depending on a browser-time bare import.

      // A vector PDF is used instead of screenshotting the UI.
      // Result: crisp text, no buttons/checkbox controls, repeated table headers
      // and clean multi-page output.
      const pdf=new jsPDF({orientation:"landscape",unit:"pt",format:"a4",compress:true});
      const pw=pdf.internal.pageSize.getWidth();
      const ph=pdf.internal.pageSize.getHeight();

      const margin=32;
      const contentW=pw-margin*2;
      const footerY=ph-30;

      const safe=(value:any)=>{
        const special:Record<string,string>={
          "Ł":"L","ł":"l","Ø":"O","ø":"o","Đ":"D","đ":"d",
          "Æ":"AE","æ":"ae","Œ":"OE","œ":"oe","ß":"ss",
          "—":"-","–":"-","−":"-","·":"-","€":"EUR "
        };
        const replaced=String(value??"").replace(/[ŁłØøĐđÆæŒœß—–−·€]/g,ch=>special[ch]||ch);
        try{return replaced.normalize("NFD").replace(/[\u0300-\u036f]/g,"");}catch{return replaced;}
      };

      const loc=(l:Location)=>{
        const code=countryCode(l.country);
        const city=(l.city||"").trim();
        return safe(city&&city!=="Other"?`${code} - ${city}`:code);
      };

      const basis=(it:DailyPerDiem)=>{
        const base=it.dayType==="FULL"?"Full day":it.dayType==="HALF"?">8h":"<=8h";
        return safe(it.breakfastApplied?`${base}; breakfast -20%`:base);
      };

      const period=(it:DailyPerDiem)=>{
        if(it.dayType==="FULL") return "Full day";
        return `${hhmm(it.startUtc)} - ${hhmm(it.endUtc)}`;
      };

      const fullDays=calc.items.filter(it=>it.dayType==="FULL").length;
      const halfDays=calc.items.filter(it=>it.dayType==="HALF").length;
      const eligibleDays=calc.items.filter(it=>it.dayType!=="NONE").length;
      const breakfastDays=calc.items.filter(it=>it.breakfastApplied).length;
      const generatedUtc=`${new Date().toISOString().slice(0,16).replace("T"," ")} UTC`;

      pdf.setProperties({
        title:`Per Diem Statement ${month} - ${selectedEmp?.id||""}`,
        subject:"Crew per diem statement",
        author:selectedEmp?.name||selectedEmp?.id||"Crew member",
        creator:"Windrose Per Diem",
      });

      let logo:string|null=null;
      try{
        const res=await fetch(DEFAULT_LOGO_URL,{cache:"no-store"});
        if(res.ok){
          const blob=await res.blob();
          logo=await new Promise<string>((resolve,reject)=>{
            const fr=new FileReader();
            fr.onload=()=>resolve(String(fr.result));
            fr.onerror=()=>reject(fr.error);
            fr.readAsDataURL(blob);
          });
        }
      }catch{}

      const drawFooter=(pageNo:number)=>{
        pdf.setDrawColor(225);
        pdf.line(margin,ph-25,pw-margin,ph-25);
        pdf.setFont("helvetica","normal");
        pdf.setFontSize(7.5);
        pdf.setTextColor(105);
        pdf.text("All times UTC. Breakfast deduction is 20% of the full-day rate where selected.",margin,ph-13);
        pdf.text(`Page ${pageNo}`,pw-margin,ph-13,{align:"right"});
        pdf.setTextColor(0);
      };

      const drawCompactPageHeader=()=>{
        if(logo){
          try{pdf.addImage(logo,"PNG",margin,18,92,31);}catch{}
        }
        pdf.setFont("helvetica","bold");
        pdf.setFontSize(13);
        pdf.setTextColor(20);
        pdf.text("PER DIEM STATEMENT",pw-margin,31,{align:"right"});
        pdf.setFont("helvetica","normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(90);
        pdf.text(`${safe(selectedEmp?.id||"")} - ${safe(selectedEmp?.name||"")} | ${month}`,pw-margin,45,{align:"right"});
        pdf.setDrawColor(215);
        pdf.line(margin,57,pw-margin,57);
        pdf.setTextColor(0);
        return 68;
      };

      const drawFirstHeader=()=>{
        let y=25;
        if(logo){
          try{pdf.addImage(logo,"PNG",margin,y,116,39);}catch{}
        }

        pdf.setFont("helvetica","bold");
        pdf.setFontSize(18);
        pdf.setTextColor(22);
        pdf.text("CREW PER DIEM STATEMENT",pw-margin,y+10,{align:"right"});

        pdf.setFont("helvetica","normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(95);
        pdf.text("Windrose Air Jetcharter GmbH",pw-margin,y+25,{align:"right"});
        pdf.text(`Generated: ${generatedUtc}`,pw-margin,y+38,{align:"right"});

        y=76;
        pdf.setDrawColor(218);
        pdf.line(margin,y,pw-margin,y);
        y+=14;

        // Employee / report information block
        const boxH=60;
        const gap=12;
        const boxW=(contentW-gap)/2;

        pdf.setFillColor(248,250,252);
        pdf.setDrawColor(226,232,240);
        pdf.roundedRect(margin,y,boxW,boxH,7,7,"FD");
        pdf.roundedRect(margin+boxW+gap,y,boxW,boxH,7,7,"FD");

        pdf.setFont("helvetica","bold");
        pdf.setFontSize(8);
        pdf.setTextColor(100);
        pdf.text("CREW MEMBER",margin+12,y+15);
        pdf.text("REPORT",margin+boxW+gap+12,y+15);

        pdf.setFont("helvetica","bold");
        pdf.setFontSize(11);
        pdf.setTextColor(25);
        pdf.text(`${safe(selectedEmp?.id||"")} - ${safe(selectedEmp?.name||"")}`,margin+12,y+32);

        pdf.setFont("helvetica","normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(75);
        const primary=selectedEmp?.basePrimary?.city
          ? `${safe(selectedEmp.basePrimary.city)}, ${safe(selectedEmp.basePrimary.country)}`
          : safe(selectedEmp?.basePrimary?.country||"");
        const secondary=selectedEmp?.baseSecondary?.city
          ? `${safe(selectedEmp.baseSecondary.city)}, ${safe(selectedEmp.baseSecondary.country)}`
          : "";
        pdf.text(`Primary base: ${primary}`,margin+12,y+46);
        if(secondary) pdf.text(`Secondary base: ${secondary}`,margin+12,y+57);

        const rx=margin+boxW+gap+12;
        pdf.setFont("helvetica","bold");
        pdf.setFontSize(11);
        pdf.setTextColor(25);
        pdf.text(`Month: ${month}`,rx,y+32);
        pdf.setFont("helvetica","normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(75);
        pdf.text(`Rate table: ${ratesYear||selectedYear}`,rx,y+46);
        pdf.text("Currency: EUR",rx,y+57);

        y+=boxH+12;

        // Summary strip
        const cards=[
          {label:"TOTAL PER DIEM",value:`EUR ${totalEUR.toFixed(2)}`},
          {label:"ELIGIBLE DAYS",value:String(eligibleDays)},
          {label:"FULL / HALF",value:`${fullDays} / ${halfDays}`},
          {label:"BREAKFAST DED.",value:String(breakfastDays)},
        ];
        const cardGap=9;
        const cardW=(contentW-cardGap*(cards.length-1))/cards.length;
        const cardH=43;
        cards.forEach((c,i)=>{
          const x=margin+i*(cardW+cardGap);
          if(i===0){
            pdf.setFillColor(15,23,42);
            pdf.setDrawColor(15,23,42);
          }else{
            pdf.setFillColor(248,250,252);
            pdf.setDrawColor(226,232,240);
          }
          pdf.roundedRect(x,y,cardW,cardH,6,6,"FD");
          pdf.setFont("helvetica","normal");
          pdf.setFontSize(7);
          pdf.setTextColor(i===0?205:105);
          pdf.text(c.label,x+10,y+13);
          pdf.setFont("helvetica","bold");
          pdf.setFontSize(i===0?13:12);
          pdf.setTextColor(i===0?255:25);
          pdf.text(c.value,x+10,y+31);
        });
        pdf.setTextColor(0);
        return y+cardH+15;
      };

      type PdfCol={key:string;label:string;width:number;align?:"left"|"right"|"center"};
      const cols:PdfCol[]=[
        {key:"date",label:"Date",width:68},
        {key:"period",label:"Period (UTC)",width:78},
        {key:"from",label:"From",width:89},
        {key:"to",label:"To",width:89},
        {key:"rate",label:"Rate",width:89},
        {key:"type",label:"Type",width:48,align:"center"},
        {key:"breakfast",label:"Breakfast",width:58,align:"center"},
        {key:"amount",label:"Per diem",width:66,align:"right"},
        {key:"basis",label:"Basis",width:0},
      ];
      const fixed=cols.slice(0,-1).reduce((s,c)=>s+c.width,0);
      cols[cols.length-1].width=contentW-fixed;

      const tableHeaderH=22;
      const baseRowH=22;

      const drawTableHeader=(y:number)=>{
        pdf.setFillColor(241,245,249);
        pdf.setDrawColor(226,232,240);
        pdf.rect(margin,y,contentW,tableHeaderH,"FD");
        pdf.setFont("helvetica","bold");
        pdf.setFontSize(7.5);
        pdf.setTextColor(70);
        let x=margin;
        for(const col of cols){
          const tx=col.align==="right"?x+col.width-6:col.align==="center"?x+col.width/2:x+6;
          pdf.text(col.label,tx,y+14,{align:col.align||"left"});
          x+=col.width;
        }
        pdf.setTextColor(0);
        return y+tableHeaderH;
      };

      const addContinuationPage=()=>{
        drawFooter(pdf.getNumberOfPages());
        pdf.addPage();
        const top=drawCompactPageHeader();
        return drawTableHeader(top);
      };

      let y=drawFirstHeader();
      y=drawTableHeader(y);

      pdf.setFont("helvetica","normal");
      pdf.setFontSize(8.2);

      for(let i=0;i<calc.items.length;i++){
        const it=calc.items[i];
        const row:any={
          date:safe(it.date),
          period:safe(period(it)),
          from:loc(it.from),
          to:loc(it.to),
          rate:loc(it.rateLocation),
          type:safe(it.dayType),
          breakfast:it.breakfastApplied?"Yes":"-",
          amount:`${it.perDiemEUR.toFixed(2)}`,
          basis:basis(it),
        };

        const basisLines=pdf.splitTextToSize(row.basis,Math.max(25,cols[cols.length-1].width-12));
        const rowH=Math.max(baseRowH,10+basisLines.length*9);

        if(y+rowH>footerY-78){
          y=addContinuationPage();
        }

        if(i%2===1){
          pdf.setFillColor(250,251,252);
          pdf.rect(margin,y,contentW,rowH,"F");
        }

        pdf.setDrawColor(238,242,246);
        pdf.line(margin,y+rowH,pw-margin,y+rowH);

        let x=margin;
        pdf.setFont("helvetica","normal");
        pdf.setFontSize(8.1);
        pdf.setTextColor(45);

        for(const col of cols){
          const value=row[col.key];
          const tx=col.align==="right"?x+col.width-6:col.align==="center"?x+col.width/2:x+6;
          if(col.key==="type"){
            pdf.setFont("helvetica","bold");
            pdf.setTextColor(it.dayType==="FULL"?30:it.dayType==="HALF"?40:110);
            pdf.text(String(value),tx,y+14,{align:"center"});
            pdf.setFont("helvetica","normal");
            pdf.setTextColor(45);
          }else if(col.key==="amount"){
            pdf.setFont("helvetica","bold");
            pdf.text(String(value),tx,y+14,{align:"right"});
            pdf.setFont("helvetica","normal");
          }else if(col.key==="basis"){
            pdf.setTextColor(95);
            pdf.text(basisLines,tx,y+13);
            pdf.setTextColor(45);
          }else{
            const maxW=col.width-12;
            let printable=String(value);
            while(pdf.getTextWidth(printable)>maxW&&printable.length>4){
              printable=printable.slice(0,-2);
            }
            if(printable!==String(value)) printable=printable.slice(0,-1)+"...";
            pdf.text(printable,tx,y+14,{align:col.align||"left"});
          }
          x+=col.width;
        }
        y+=rowH;
      }

      if(!calc.items.length){
        pdf.setFont("helvetica","italic");
        pdf.setFontSize(9);
        pdf.setTextColor(110);
        pdf.text(`No per-diem entries for ${month}.`,margin+8,y+20);
        pdf.setTextColor(0);
        y+=34;
      }

      if(calc.warnings.length){
        const warningLines=calc.warnings.flatMap(w=>pdf.splitTextToSize(`- ${safe(w)}`,contentW-20));
        const warningH=20+warningLines.length*9;
        if(y+warningH>footerY-78) y=addContinuationPage();
        pdf.setFillColor(255,251,235);
        pdf.setDrawColor(253,230,138);
        pdf.roundedRect(margin,y+8,contentW,warningH,6,6,"FD");
        pdf.setFont("helvetica","bold");
        pdf.setFontSize(7.5);
        pdf.setTextColor(146,64,14);
        pdf.text("CALCULATION NOTES",margin+10,y+21);
        pdf.setFont("helvetica","normal");
        pdf.setFontSize(7.5);
        pdf.text(warningLines,margin+10,y+34);
        pdf.setTextColor(0);
        y+=warningH+14;
      }

      // Final total + approval block.
      const finalBlockH=66;
      if(y+finalBlockH>footerY) y=addContinuationPage();

      y+=10;
      pdf.setDrawColor(203,213,225);
      pdf.line(margin,y,pw-margin,y);
      y+=12;

      pdf.setFont("helvetica","normal");
      pdf.setFontSize(8);
      pdf.setTextColor(95);
      pdf.text("Prepared by",margin,y+12);
      pdf.setFont("helvetica","bold");
      pdf.setFontSize(9.5);
      pdf.setTextColor(30);
      pdf.text(`${safe(selectedEmp?.name||"")} (${safe(selectedEmp?.id||"")})`,margin,y+28);

      const signX=margin+220;
      pdf.setFont("helvetica","normal");
      pdf.setFontSize(8);
      pdf.setTextColor(95);
      pdf.text("Crew signature",signX,y+12);
      pdf.setDrawColor(150);
      pdf.line(signX,y+30,signX+150,y+30);

      const approvalX=signX+190;
      pdf.text("Approval / signature",approvalX,y+12);
      pdf.line(approvalX,y+30,approvalX+150,y+30);

      const totalX=pw-margin-170;
      pdf.setFillColor(15,23,42);
      pdf.setDrawColor(15,23,42);
      pdf.roundedRect(totalX,y,170,42,7,7,"FD");
      pdf.setFont("helvetica","normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor(205);
      pdf.text("TOTAL PER DIEM",totalX+12,y+14);
      pdf.setFont("helvetica","bold");
      pdf.setFontSize(14);
      pdf.setTextColor(255);
      pdf.text(`EUR ${totalEUR.toFixed(2)}`,totalX+158,y+30,{align:"right"});
      pdf.setTextColor(0);

      // Footer on every page.
      const pages=pdf.getNumberOfPages();
      for(let p=1;p<=pages;p++){
        pdf.setPage(p);
        drawFooter(p);
      }

      pdf.save(`per_diem_${selectedEmp?.id||"EMP"}_${month}.pdf`);
    }catch(err){
      console.error("PDF export failed:",err);
      const message=err instanceof Error ? err.message : String(err||"Unknown PDF error");
      alert(`PDF export failed: ${message}`);
    }
  }

  return <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-white text-slate-900">
  <div className="mx-auto max-w-6xl p-4 md:p-6 space-y-4">
    <div className="rounded-3xl bg-gradient-to-r from-slate-950 via-slate-900 to-sky-950 p-4 md:p-5 shadow-lg shadow-slate-300/40">
    <div className="flex items-center gap-4">
      <div className="rounded-2xl bg-white/95 p-2 shadow-sm"><img src={DEFAULT_LOGO_URL} alt="Logo" className="h-10 w-auto"/></div>
      <Card className="flex-1 border-white/10 bg-white/95"><CardContent>
        <div className="flex items-end gap-3 flex-wrap">
          <div><label className="mb-1 block text-sm font-medium">Employee</label><select className="w-[220px] rounded-xl border px-3 py-2 text-sm" value={selectedEmpId} onChange={e=>setSelectedEmpId(e.target.value)}>{employees.map(e=><option key={e.id} value={e.id}>{e.id} — {e.name}</option>)}</select></div>
          <Button variant="outline" className="gap-2" onClick={openPilotProfileEditor}><IconEdit className="h-4 w-4"/> {pilotProfileComplete?"Edit pilot profile":"Create pilot profile"}</Button>
          <div className="grow"/><label className="mb-1 block text-sm font-medium">Month</label><input type="month" className="rounded-xl border px-3 py-2 text-sm" value={month} onChange={e=>setMonth(e.target.value)}/>
        </div>
        {empPanelOpen && <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Pilot profile is stored only in this browser. Employee ID must be exactly 3 letters. Primary Base is required; Secondary Home Base is optional.
          </div>
          <div><label className="mb-1 block text-sm font-medium">Employee ID (3 letters)</label><Input value={empForm.id} maxLength={3} onChange={e=>setEmpForm({...empForm,id:e.target.value.toUpperCase()})}/></div>
          <div><label className="mb-1 block text-sm font-medium">Employee Name</label><Input value={empForm.name} onChange={e=>setEmpForm({...empForm,name:e.target.value})}/></div>
          <div><label className="mb-1 block text-sm font-medium">Primary Base — Country</label><Input value={empForm.basePrimary.country} onChange={e=>setEmpForm({...empForm,basePrimary:{...empForm.basePrimary,country:e.target.value}})}/></div>
          <div><label className="mb-1 block text-sm font-medium">Primary Base — City</label><Input value={empForm.basePrimary.city} onChange={e=>setEmpForm({...empForm,basePrimary:{...empForm.basePrimary,city:e.target.value}})}/></div>
          <div className="md:col-span-2 border-t pt-3"><details><summary className="cursor-pointer text-sm font-medium">Secondary Home Base (optional)</summary><div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            <select className="rounded-xl border px-3 py-2 text-sm" value={empForm.baseSecondary.country} onChange={e=>{const c=e.target.value;setEmpForm({...empForm,baseSecondary:{country:c,city:cityList(c)[0]||""}});}}><option value="">— None —</option>{allCountries.map(c=><option key={c}>{c}</option>)}</select>
            <select className="rounded-xl border px-3 py-2 text-sm" value={empForm.baseSecondary.city} onChange={e=>setEmpForm({...empForm,baseSecondary:{...empForm.baseSecondary,city:selectValueToCity(e.target.value)}})}><option value="">— None —</option>{empForm.baseSecondary.country && ["",...cityList(empForm.baseSecondary.country)].map(c=><option key={c||CITY_COUNTRY_ONLY_SENTINEL} value={cityToSelectValue(c)}>{c||"(Country rate)"}</option>)}</select>
          </div></details></div>
          <div className="md:col-span-2"><Button onClick={addOrUpdateEmployee}>Save Employee</Button></div>
        </div>}
      </CardContent></Card>
    </div>
    </div>

    {employeesHydrated && !pilotProfileComplete && <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="font-semibold text-amber-950">Complete pilot setup to continue</div>
          <div className="mt-1 text-sm text-amber-900/80">Start with your pilot profile, then the setup guide will take you through FL3XX, automatic sync and the permanent calendar.</div>
        </div>
        <Button className="shrink-0" onClick={()=>setOnboardingOpen(true)}>Open setup guide</Button>
      </div>
    </div>}

    <div className="flex items-center gap-3 flex-wrap">
      <Card className="p-3 flex items-center gap-3">
        <Badge className={ratesStatus==="error"||ratesYearMismatch?"border-amber-300 bg-amber-50 text-amber-800":"border-emerald-200 bg-emerald-50 text-emerald-700"}>
          {ratesStatus==="loaded" ? `Rates ${ratesYear} · automatic` : ratesStatus==="loading" ? `Loading ${selectedYear} rates…` : `Rates ${selectedYear} missing`}
        </Badge>
        <label className="text-xs cursor-pointer text-slate-500 hover:text-slate-700"><input type="file" accept=".json,.csv" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)onUploadRatesFile(f);}}/><span className="inline-flex items-center gap-1"><IconUpload className="h-3.5 w-3.5"/> Manual override</span></label>
      </Card>
      <Button variant="outline" onClick={()=>setFl3xxPanelOpen(v=>!v)}>FL3XX & Calendar</Button>
      <Button variant={onboardingComplete?"outline":"secondary"} onClick={()=>setOnboardingOpen(v=>!v)}>
        {onboardingComplete?"Setup guide":`Finish setup · ${onboardingDoneCount}/4`}
      </Button>
      <Button variant="outline" onClick={()=>setAdminPanelOpen(v=>!v)}>Fleet Admin</Button>
      <div className="grow"/>
      <Button variant="outline" title={exportDisabledReason} disabled={!!exportDisabledReason} onClick={exportCSV}>Export CSV</Button>
    </div>

    {(ratesStatus==="error"||ratesYearMismatch) && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {ratesStatus==="error"
        ? <><strong>Rates {selectedYear} not found.</strong> Add <code>per_diem_{selectedYear}.json</code> to the app's <code>public</code> folder.</>
        : <><strong>Rates year mismatch:</strong> selected month is {selectedYear}, but loaded rates are {ratesYear}.</>}
    </div>}

    <Card className="overflow-hidden border-slate-200">
      <CardContent className="py-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
            <Badge className={autoSyncEnabled===true
              ?"border-emerald-200 bg-emerald-50 text-emerald-700"
              :autoSyncEnabled===false
                ?"border-amber-200 bg-amber-50 text-amber-800"
                :"border-slate-200 bg-slate-50 text-slate-600"}>
              {syncStatusLabel}
            </Badge>
            {serverArchiveMode&&<Badge className="border-sky-200 bg-sky-50 text-sky-700">D1 protected</Badge>}
            {bestSyncAt&&<span className="text-xs text-slate-600">Last server sync: <strong>{formatSyncTimestamp(bestSyncAt)}</strong></span>}
            {serverArchiveMode&&<span className="text-xs text-slate-600"><strong>{serverArchiveCount}</strong> archived event(s)</span>}
            {serverArchiveCoverage&&<span className="text-xs text-slate-500">Archive {serverArchiveCoverage.from} → {serverArchiveCoverage.to}</span>}
            {liveTimedCoverage&&<span className="text-xs text-slate-500">Live feed {liveTimedCoverage.from} → {liveTimedCoverage.to}</span>}
            {hiddenIcsKeys.length>0&&<span className="text-xs text-slate-500">Hidden: <strong>{hiddenIcsKeys.length}</strong></span>}
            {lastHiddenKey&&<button type="button" className="text-xs font-medium text-sky-700 hover:underline" onClick={undoLastHide}>Undo last hide</button>}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" onClick={()=>setFl3xxPanelOpen(true)}>Settings</Button>
            <Button title={!pilotProfileComplete?"Create pilot profile first":undefined} onClick={()=>void syncFl3xxCalendar()} disabled={!pilotProfileComplete||fl3xxSyncing||historicalIcsImporting}>
              {fl3xxSyncing?"Refreshing…":"Refresh now"}
            </Button>
          </div>
        </div>
        {autoSyncLastError&&<div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Automatic sync warning: <strong>{autoSyncLastError}</strong>
        </div>}
        {serverArchiveCoverage&&fl3xxFromDate<serverArchiveCoverage.from&&<div className="mt-2 text-xs font-medium text-amber-700">Selected range starts before the D1 archive history.</div>}
      </CardContent>
    </Card>

    {icsImportStatus && <div className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-800">
      {icsImportStatus}{lastSyncAt?<span className="ml-2 text-sky-600">Last manual refresh: {lastSyncAt}</span>:null}
    </div>}

    {onboardingOpen && <Card className="overflow-hidden border-sky-200 shadow-md">
      <CardHeader>
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Pilot Setup</CardTitle>
              <Badge className={onboardingReadyToFinish?"border-emerald-200 bg-emerald-50 text-emerald-700":"border-sky-200 bg-sky-50 text-sky-700"}>
                {onboardingDoneCount}/4 complete
              </Badge>
            </div>
            <div className="mt-1 text-sm text-slate-500">Four quick steps. Once finished, FL3XX history, background sync and the permanent calendar work automatically.</div>
          </div>
          <Button variant="secondary" onClick={()=>setOnboardingOpen(false)}>Later</Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">

          <div className={`rounded-2xl border p-4 ${pilotProfileComplete?"border-emerald-200 bg-emerald-50/50":"border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2">
              <div className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${pilotProfileComplete?"bg-emerald-600 text-white":"bg-slate-900 text-white"}`}>1</div>
              <div className="font-semibold text-slate-900">Pilot profile</div>
              <div className="grow"/>
              {pilotProfileComplete&&<Badge className="border-emerald-200 bg-white text-emerald-700">Done</Badge>}
            </div>
            <div className="mt-2 text-sm text-slate-600">Employee ID and home bases are required for correct per-diem calculation and fleet identification.</div>
            {pilotProfileComplete&&selectedEmp&&<div className="mt-2 rounded-xl border border-emerald-100 bg-white px-3 py-2 text-sm">
              <strong>{selectedEmp.id} · {selectedEmp.name}</strong>
              <div className="mt-1 text-xs text-slate-500">Primary: {selectedEmp.basePrimary.city}, {selectedEmp.basePrimary.country}{selectedEmp.baseSecondary.city?` · Secondary: ${selectedEmp.baseSecondary.city}, ${selectedEmp.baseSecondary.country}`:""}</div>
            </div>}
            <div className="mt-3">
              <Button variant={pilotProfileComplete?"secondary":"default"} onClick={openPilotProfileEditor}>{pilotProfileComplete?"Review profile":"Create pilot profile"}</Button>
            </div>
          </div>

          <div className={`rounded-2xl border p-4 ${onboardingConnectionReady?"border-emerald-200 bg-emerald-50/50":"border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2">
              <div className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${onboardingConnectionReady?"bg-emerald-600 text-white":"bg-slate-900 text-white"}`}>2</div>
              <div className="font-semibold text-slate-900">Connect FL3XX</div>
              <div className="grow"/>
              {onboardingConnectionReady&&<Badge className="border-emerald-200 bg-white text-emerald-700">Connected</Badge>}
            </div>
            <div className="mt-2 text-sm text-slate-600">Paste your personal FL3XX iCal URL, User ID and Password. The password is not saved in this browser.</div>
            <div className="mt-3 space-y-2">
              <Input placeholder="https://app.fl3xx.com/.../personSchedules/...ics" value={fl3xxFeedUrl} onChange={e=>setFl3xxFeedUrl(e.target.value)}/>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input placeholder="FL3XX User ID" value={fl3xxUser} onChange={e=>setFl3xxUser(e.target.value)}/>
                <Input type="password" autoComplete="current-password" placeholder="FL3XX Password" value={fl3xxPassword} onChange={e=>setFl3xxPassword(e.target.value)}/>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button disabled={!pilotProfileComplete||fl3xxSyncing} onClick={()=>void syncFl3xxCalendar()}>{fl3xxSyncing?"Connecting…":onboardingConnectionReady?"Refresh connection":"Test connection & sync"}</Button>
              {lastServerSyncAt&&<span className="text-xs text-slate-500">Server sync: {formatSyncTimestamp(lastServerSyncAt)}</span>}
            </div>
          </div>

          <div className={`rounded-2xl border p-4 ${onboardingAutoSyncReady?"border-emerald-200 bg-emerald-50/50":"border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2">
              <div className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${onboardingAutoSyncReady?"bg-emerald-600 text-white":"bg-slate-900 text-white"}`}>3</div>
              <div className="font-semibold text-slate-900">Enable automatic sync</div>
              <div className="grow"/>
              {onboardingAutoSyncReady&&<Badge className="border-emerald-200 bg-white text-emerald-700">ON</Badge>}
            </div>
            <div className="mt-2 text-sm text-slate-600">Cloudflare keeps your D1 archive and calendar current even when the app is closed.</div>
            <div className="mt-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs text-slate-500">Opt-in only. FL3XX credentials are encrypted before storage and can be deleted at any time.</div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button disabled={!onboardingConnectionReady||autoSyncLoading} onClick={()=>void callAutoSyncAction("enableAutoSync")}>
                {autoSyncLoading?"Working…":onboardingAutoSyncReady?"Update credentials":"Enable auto-sync"}
              </Button>
              <Button variant="secondary" disabled={!pilotProfileComplete||!fl3xxPassword||autoSyncLoading} onClick={()=>void callAutoSyncAction("autoSyncStatus")}>Check status</Button>
              {autoSyncLastSuccess&&<span className="text-xs text-slate-500">Last success: {formatSyncTimestamp(autoSyncLastSuccess)}</span>}
            </div>
            {autoSyncLastError&&<div className="mt-2 text-xs font-medium text-amber-800">{autoSyncLastError}</div>}
          </div>

          <div className={`rounded-2xl border p-4 ${onboardingCalendarReady?"border-emerald-200 bg-emerald-50/50":"border-slate-200 bg-white"}`}>
            <div className="flex items-center gap-2">
              <div className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${onboardingCalendarReady?"bg-emerald-600 text-white":"bg-slate-900 text-white"}`}>4</div>
              <div className="font-semibold text-slate-900">Add permanent calendar</div>
              <div className="grow"/>
              {onboardingCalendarReady&&<Badge className="border-emerald-200 bg-white text-emerald-700">Ready</Badge>}
            </div>
            <div className="mt-2 text-sm text-slate-600">Create your private D1-backed calendar link. Historical flights stay available even after FL3XX removes them from its own feed.</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={!onboardingConnectionReady||calendarFeedLoading} onClick={()=>void ensurePersonalCalendarFeed()}>
                {calendarFeedLoading?"Creating…":onboardingCalendarReady?"Refresh calendar link":"Create calendar link"}
              </Button>
              {calendarFeedUrl&&<>
                <Button variant="secondary" onClick={()=>void copyCalendarFeedUrl()}>Copy link</Button>
                <a href={appleCalendarUrl()} className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-slate-800">Open in Apple Calendar</a>
              </>}
            </div>
            {calendarFeedUrl&&<div className="mt-2 break-all rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs text-slate-500">{calendarFeedUrl}</div>}
          </div>

        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-slate-900">{onboardingReadyToFinish?"Everything is ready":"Complete all four steps"}</div>
            <div className="mt-1 text-xs text-slate-500">{onboardingReadyToFinish?"Finish setup and the guide will stay out of the way. You can reopen it anytime from the top toolbar.":"The setup guide does not change your per-diem data. It only connects the automation and permanent calendar."}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {onboardingComplete&&<Button variant="outline" onClick={restartOnboarding}>Reset guide</Button>}
            <Button disabled={!onboardingReadyToFinish} onClick={finishOnboarding}>Finish setup</Button>
          </div>
        </div>
      </CardContent>
    </Card>}

    {adminPanelOpen && <Card className="overflow-hidden border-slate-300">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Fleet Admin</CardTitle>
          <Badge className="border-slate-200 bg-slate-50 text-slate-600">Protected</Badge>
          {adminFleet&&<span className="text-xs text-slate-500">Updated {formatSyncTimestamp(adminFleet.generatedAt)}</span>}
        </div>
      </CardHeader>
      <CardContent>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex flex-col gap-2 md:flex-row md:items-end">
            <div className="min-w-0 flex-1">
              <label className="mb-1 block text-sm font-medium">Fleet Admin key</label>
              <Input type="password" autoComplete="off" value={adminKey} onChange={e=>setAdminKey(e.target.value)} placeholder="Admin access key"/>
              <div className="mt-1 text-xs text-slate-500">Kept only in the current browser tab memory. It is never saved to localStorage or D1.</div>
            </div>
            <div className="flex gap-2">
              <Button onClick={()=>void loadFleetAdmin()} disabled={adminLoading}>{adminLoading?"Loading…":adminFleet?"Refresh fleet status":"Open fleet status"}</Button>
              <Button variant="secondary" onClick={()=>{setAdminPanelOpen(false);setAdminKey("");setAdminFleet(null);setAdminError("");}}>Close & clear key</Button>
            </div>
          </div>
          {adminError&&<div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{adminError}</div>}
        </div>

        {adminFleet&&<>
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Pilots</div><div className="mt-1 text-xl font-semibold">{adminFleet.summary.pilots}</div></div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3"><div className="text-xs text-emerald-700">Auto-sync ON</div><div className="mt-1 text-xl font-semibold text-emerald-800">{adminFleet.summary.autoSyncOn}</div></div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3"><div className="text-xs text-amber-700">Stale &gt; 8h</div><div className="mt-1 text-xl font-semibold text-amber-800">{adminFleet.summary.stale}</div></div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3"><div className="text-xs text-rose-700">With errors</div><div className="mt-1 text-xl font-semibold text-rose-800">{adminFleet.summary.withErrors}</div></div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Pilot</th>
                  <th className="px-3 py-2 font-medium">Auto-sync</th>
                  <th className="px-3 py-2 font-medium">Last success</th>
                  <th className="px-3 py-2 font-medium">Archive</th>
                  <th className="px-3 py-2 font-medium">Live</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {adminFleet.pilots.map(p=>{
                  const ageClass=adminSyncAgeClass(p.lastSuccessAt);
                  const hasError=!!p.lastError;
                  const statusText=hasError?"ERROR":p.autoSyncEnabled?(ageClass==="stale"||ageClass==="unknown"?"STALE":"OK"):"OFF";
                  const statusClass=hasError
                    ?"border-rose-200 bg-rose-50 text-rose-700"
                    :statusText==="OK"
                      ?"border-emerald-200 bg-emerald-50 text-emerald-700"
                      :statusText==="STALE"
                        ?"border-amber-200 bg-amber-50 text-amber-800"
                        :"border-slate-200 bg-slate-50 text-slate-600";
                  return <tr key={p.personScheduleId} className="align-top">
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{p.displayName||"Unknown pilot"}</div>
                      <div className="mt-0.5 text-slate-500">{p.employeeId?`${p.employeeId} · `:""}FL3XX {p.personScheduleId}</div>
                    </td>
                    <td className="px-3 py-3">{p.autoSyncEnabled?<Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">ON</Badge>:<Badge className="border-slate-200 bg-slate-50 text-slate-600">OFF</Badge>}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{p.lastSuccessAt?formatSyncTimestamp(p.lastSuccessAt):"—"}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-800">{p.archiveCount} events</div>
                      <div className="mt-0.5 whitespace-nowrap text-slate-500">{p.archiveFrom&&p.archiveTo?`${p.archiveFrom} → ${p.archiveTo}`:"—"}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-800">{p.liveCount} events</div>
                      <div className="mt-0.5 whitespace-nowrap text-slate-500">{p.liveFrom&&p.liveTo?`${p.liveFrom} → ${p.liveTo}`:"—"}</div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge className={statusClass}>{statusText}</Badge>
                      {p.failureCount>0&&<div className="mt-1 text-slate-500">Failures: {p.failureCount}</div>}
                      {p.lastError&&<div className="mt-1 max-w-sm text-rose-700">{p.lastError}</div>}
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-2 text-xs text-slate-500">No FL3XX passwords, encrypted credential blobs, or private calendar tokens are exposed by this dashboard.</div>
        </>}
      </CardContent>
    </Card>}

    {fl3xxPanelOpen && <Card><CardHeader><CardTitle>FL3XX & Calendar</CardTitle></CardHeader><CardContent>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="md:col-span-2">
          <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">Advanced / recovery tools</summary>
            <div className="mt-3">
              <label className="mb-1 block text-sm font-medium">Proxy URL</label>
              <Input placeholder="https://your-worker.workers.dev/" value={fl3xxProxyUrl} onChange={e=>setFl3xxProxyUrl(e.target.value)}/>
              <div className="mt-1 text-xs text-neutral-500">Technical setting. Normally you do not need to change this.</div>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <div className="text-sm font-medium">D1 recovery & diagnostics</div>
                <div className="mt-1 text-xs text-slate-500">The permanent D1 archive is managed automatically. Use the tools below only for backup, historical recovery, diagnostics, or legacy-browser recovery.</div>

                <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                  <div className="text-sm font-medium text-slate-800">D1 Archive Backup</div>
                  <div className="mt-1 text-xs text-slate-500">Downloads a fresh server-side backup for this pilot only: permanent archived events, current live movements, calendar-feed metadata, and sync history. FL3XX credentials and the private calendar token are not included.</div>
                  <div className="mt-2">
                    <Button type="button" variant="secondary" title={!pilotProfileComplete?"Create pilot profile first":undefined} onClick={()=>void downloadPersonalD1Backup()} disabled={!pilotProfileComplete||d1BackupLoading||fl3xxSyncing||historicalIcsImporting}>
                      {d1BackupLoading?"Preparing backup…":"Download D1 backup (.json)"}
                    </Button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <label className={`inline-flex items-center rounded-xl px-3 py-2 text-sm font-medium ${historicalIcsImporting ? "cursor-wait bg-slate-200 text-slate-500" : "cursor-pointer bg-sky-100 text-sky-900 hover:bg-sky-200"}`}>
                    <input
                      type="file"
                      accept=".ics,text/calendar"
                      className="hidden"
                      disabled={!pilotProfileComplete || historicalIcsImporting || fl3xxSyncing}
                      onChange={e=>{const f=e.target.files?.[0]; if(f)void onImportHistoricalFl3xxIcs(f); e.currentTarget.value="";}}
                    />
                    {historicalIcsImporting ? "Importing historical snapshot…" : "Import historical FL3XX snapshot"}
                  </label>
                  <Button type="button" variant="secondary" onClick={downloadRawFl3xxFeed} disabled={!rawFeedText}>Download merged archive ICS</Button>
                  <Button type="button" variant="secondary" onClick={restoreAllHidden} disabled={!hiddenIcsKeys.length}>Restore hidden ({hiddenIcsKeys.length})</Button>
                </div>

                {rawDiag&&<details className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium text-slate-600">Diagnostics</summary>
                  <div className={`mt-2 text-xs ${rawDiag.unparsedTimedCount>0 || (rawDiag.rawTimedFrom && feedCoverage?.from && rawDiag.rawTimedFrom<feedCoverage.from) ? "text-amber-800" : "text-slate-500"}`}>
                    Returned {rawDiag.eventCount} VEVENT(s)
                    {" · "}all events {rawDiag.rawFrom||"?"} → {rawDiag.rawTo||"?"}
                    {" · "}timed {rawDiag.rawTimedFrom||"none"} → {rawDiag.rawTimedTo||"none"}
                    {" · "}all-day {rawDiag.allDayCount}
                    {" · "}parsed timed {rawDiag.parsedTimedCount}
                    {" · "}unparsed timed {rawDiag.unparsedTimedCount}.
                    {rawDiag.unparsedTimedCount>0&&<span className="ml-1 font-medium">{rawDiag.unparsedTimedCount} timed event(s) could not be parsed.</span>}
                  </div>
                </details>}

                <details className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium text-slate-500">Legacy browser fallback tools</summary>
                  <div className="mt-2 text-xs text-slate-500">These tools are no longer used as the primary archive. They remain only for recovery of data saved by older app versions.</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-200">
                      <input type="file" accept=".ics,text/calendar" multiple className="hidden" onChange={e=>{void onImportIcsFiles(e.target.files);e.currentTarget.value="";}}/>
                      Import ICS to browser fallback
                    </label>
                    <Button type="button" variant="secondary" onClick={recoverLegacyTrips}>Recover legacy trips</Button>
                    <Button type="button" variant="secondary" onClick={exportFl3xxArchive} disabled={!fl3xxArchive.length}>Backup browser fallback</Button>
                    <label className="inline-flex cursor-pointer items-center rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-200">
                      <input type="file" accept="application/json,.json" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)onImportFl3xxArchive(f);e.currentTarget.value="";}}/>
                      Restore browser fallback
                    </label>
                    <span className="inline-flex items-center px-2 text-xs text-slate-400">{fl3xxArchive.length} cached movement(s)</span>
                  </div>
                </details>
              </div>
            </div>
          </details>
        </div>
        <div className="md:col-span-2"><label className="mb-1 block text-sm font-medium">FL3XX calendar URL</label><Input placeholder="https://app.fl3xx.com/api/external/ical/personSchedules/123456.ics" value={fl3xxFeedUrl} onChange={e=>setFl3xxFeedUrl(e.target.value)}/></div>
        <div><label className="mb-1 block text-sm font-medium">FL3XX User ID</label><Input autoComplete="username" value={fl3xxUser} onChange={e=>setFl3xxUser(e.target.value)}/></div>
        <div><label className="mb-1 block text-sm font-medium">FL3XX Password</label><Input type="password" autoComplete="current-password" value={fl3xxPassword} onChange={e=>setFl3xxPassword(e.target.value)}/><div className="mt-1 text-xs text-neutral-500">Password is not saved to localStorage. If you explicitly enable Automatic Sync, an encrypted copy is stored server-side in D1 and can be deleted from the Auto-Sync controls.</div></div>
        <div className="md:col-span-2 mt-1">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-sm font-semibold text-slate-800">Automation & Calendar</div>
            <div className="mt-1 text-xs text-slate-500">Set it once: automatic sync keeps D1 current in the background, while the private calendar feed prevents old FL3XX events from disappearing from Apple Calendar.</div>
            <div className="mt-3 rounded-xl border border-sky-100 bg-sky-50/70 p-3">
              <div className="text-sm font-medium text-slate-800">Personal Calendar Feed</div>
              <div className="mt-1 text-xs text-slate-500">Creates a private, permanent calendar subscription backed by D1. Each pilot gets a separate link tied to their FL3XX person schedule. Treat the link as private — anyone who has it can read that pilot's flight/TRV calendar.</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" variant="secondary" title={!pilotProfileComplete?"Create pilot profile first":undefined} onClick={()=>void ensurePersonalCalendarFeed()} disabled={!pilotProfileComplete||calendarFeedLoading||fl3xxSyncing}>
                  {calendarFeedLoading?"Preparing calendar…":calendarFeedUrl?"Refresh calendar link":"Create personal calendar link"}
                </Button>
                {calendarFeedUrl&&<>
                  <Button type="button" variant="secondary" onClick={()=>void copyCalendarFeedUrl()}>Copy link</Button>
                  <a href={appleCalendarUrl()} className="inline-flex items-center rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">Open in Apple Calendar</a>
                </>}
              </div>
              {calendarFeedUrl&&<div className="mt-2 break-all rounded-lg bg-white px-3 py-2 text-xs text-slate-500">{calendarFeedUrl}</div>}
            </div>

            <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-medium text-slate-800">Automatic FL3XX → D1 Sync</div>
                {autoSyncEnabled===true&&<Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">ON</Badge>}
                {autoSyncEnabled===false&&<Badge className="border-slate-200 bg-white text-slate-600">OFF</Badge>}
                {autoSyncEnabled===null&&<Badge className="border-slate-200 bg-white text-slate-500">Status not checked</Badge>}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Opt-in server sync keeps D1 and the private Apple Calendar feed current even when the app is closed. FL3XX credentials are encrypted before storage; the encryption key lives separately as a Cloudflare Worker Secret.
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" variant="secondary" title={!pilotProfileComplete?"Create pilot profile first":undefined} onClick={()=>void callAutoSyncAction("enableAutoSync")} disabled={!pilotProfileComplete||autoSyncLoading||fl3xxSyncing}>
                  {autoSyncLoading?"Working…":autoSyncEnabled?"Update credentials / re-enable":"Enable auto-sync"}
                </Button>
                <Button type="button" variant="secondary" onClick={()=>void callAutoSyncAction("autoSyncStatus")} disabled={!pilotProfileComplete||autoSyncLoading||fl3xxSyncing}>
                  Check status
                </Button>
                {autoSyncEnabled===true&&<Button type="button" variant="outline" onClick={()=>void callAutoSyncAction("disableAutoSync")} disabled={autoSyncLoading||fl3xxSyncing}>
                  Disable & delete credentials
                </Button>}
              </div>
              {(autoSyncLastSuccess||autoSyncLastError)&&<div className="mt-2 space-y-1 text-xs">
                {autoSyncLastSuccess&&<div className="text-emerald-700">Last automatic success: <strong>{formatSyncTimestamp(autoSyncLastSuccess)}</strong></div>}
                {autoSyncLastError&&<div className="text-amber-800">Last error: <strong>{autoSyncLastError}</strong></div>}
              </div>}
            </div>

          </div>
        </div>
        <div><label className="mb-1 block text-sm font-medium">Import from</label><Input type="date" value={fl3xxFromDate} onChange={e=>setFl3xxFromDate(e.target.value)}/></div>
        <div><label className="mb-1 block text-sm font-medium">Import to</label><Input type="date" value={fl3xxToDate} onChange={e=>setFl3xxToDate(e.target.value)}/><div className="mt-1 text-xs text-slate-500">Defaults to the selected month. You can narrow it to any duty period.</div></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" title={!pilotProfileComplete?"Create pilot profile first":undefined} onClick={()=>void syncFl3xxCalendar()} disabled={!pilotProfileComplete||fl3xxSyncing||historicalIcsImporting}>{fl3xxSyncing?"Refreshing…":"Refresh now"}</Button>
        <Button onClick={()=>setFl3xxPanelOpen(false)}>Done</Button>
      </div>
    </CardContent></Card>}

    <Card className="overflow-hidden">
      <CardContent className="py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">{month}</span>
          <Badge className="border-sky-200 bg-sky-50 text-sky-700">{monthFlights} Flight{monthFlights===1?"":"s"}</Badge>
          <Badge className="border-amber-200 bg-amber-50 text-amber-700">{monthTrv} TRV</Badge>
          {monthManual>0&&<Badge className="border-violet-200 bg-violet-50 text-violet-700">{monthManual} Manual</Badge>}
          <Badge>{needsRouteReview?"TRV review required":`${calc.items.length} per-diem day${calc.items.length===1?"":"s"}`}</Badge>
          <span className="ml-auto font-semibold">{needsRouteReview?"Pending review":`€ ${totalEUR.toFixed(2)}`}</span>
          {!needsRouteReview && (tripSummary.open>0
            ? <Badge className="border-amber-300 bg-amber-100 text-amber-800">Open trip — return to home base missing</Badge>
            : tripSummary.closed>0
              ? <Badge className="border-emerald-300 bg-emerald-100 text-emerald-800">Trips closed{tripSummary.lastClosedAt?` · ${locLabel(tripSummary.lastClosedAt)}`:""}</Badge>
              : <Badge className="text-slate-500">No per-diem trip detected</Badge>)}
        </div>
      </CardContent>
    </Card>

    <Card><CardHeader className="flex items-center justify-between"><CardTitle>Trip Legs (UTC)</CardTitle><div className="flex gap-2"><Button variant="secondary" className="gap-2" onClick={addLeg}><IconPlus className="h-4 w-4"/> Add new leg</Button><Button variant="secondary" className="gap-2" onClick={addNextLeg}><IconPlus className="h-4 w-4"/> Next leg</Button></div></CardHeader>
      <CardContent className="space-y-3">
      <div className="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
        Missing proceeding in FL3XX? Use <strong>+ TRV after</strong> on the movement before the missing proceeding. The app pre-fills the most likely route and time; review it before submitting the report.
      </div>
      {needsRouteReview && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Calculation and export are paused. Check the highlighted TRV routes and UTC times against your actual travel, then confirm each route or hide an incorrect imported duplicate.
      </div>}
      {reportEditLegs.map(leg=>{const invalid=new Date(leg.startUtc+":00Z")>=new Date(leg.endUtc+":00Z");const tone=movementTone(leg.movementType);return <div key={leg.id} className={`grid grid-cols-1 lg:grid-cols-12 gap-2 items-end rounded-2xl border border-slate-200 p-3 ${tone.row}`}>
        <div className="lg:col-span-2"><label className="text-xs block">Start UTC</label><input type="datetime-local" step={300} className={`w-full rounded-xl border px-3 py-2 text-sm ${invalid?"border-red-500":""}`} value={leg.startUtc} onChange={e=>editReportLeg(leg.id,x=>({...x,startUtc:e.target.value}))}/></div>
        <div className="lg:col-span-2"><label className="text-xs block">End UTC</label><input type="datetime-local" step={300} className={`w-full rounded-xl border px-3 py-2 text-sm ${invalid?"border-red-500":""}`} value={leg.endUtc} onChange={e=>editReportLeg(leg.id,x=>({...x,endUtc:e.target.value}))}/></div>
        <div className="lg:col-span-2"><label className="text-xs block">From — Country</label><select className="w-full rounded-xl border px-3 py-2 text-sm" value={leg.from.country} onChange={e=>{const c=e.target.value;editReportLeg(leg.id,x=>({...x,from:{country:c,city:""}}));}}>{!leg.from.country && <option value="">Select country</option>}{allCountries.map(c=><option key={c}>{c}</option>)}</select></div>
        <div className="lg:col-span-1"><label className="text-xs block">From — City</label><select className="w-full rounded-xl border px-3 py-2 text-sm" value={cityToSelectValue(leg.from.city)} onChange={e=>editReportLeg(leg.id,x=>({...x,from:{...x.from,city:selectValueToCity(e.target.value)}}))}>{["",...cityList(leg.from.country)].map(c=><option key={c||CITY_COUNTRY_ONLY_SENTINEL} value={cityToSelectValue(c)}>{c||"(Country rate)"}</option>)}</select></div>
        <div className="lg:col-span-2"><label className="text-xs block">To — Country</label><select className="w-full rounded-xl border px-3 py-2 text-sm" value={leg.to.country} onChange={e=>{const c=e.target.value;editReportLeg(leg.id,x=>({...x,to:{country:c,city:""}}));}}>{!leg.to.country && <option value="">Select country</option>}{allCountries.map(c=><option key={c}>{c}</option>)}</select></div>
        <div className="lg:col-span-1"><label className="text-xs block">To — City</label><select className="w-full rounded-xl border px-3 py-2 text-sm" value={cityToSelectValue(leg.to.city)} onChange={e=>editReportLeg(leg.id,x=>({...x,to:{...x.to,city:selectValueToCity(e.target.value)}}))}>{["",...cityList(leg.to.country)].map(c=><option key={c||CITY_COUNTRY_ONLY_SENTINEL} value={cityToSelectValue(c)}>{c||"(Country rate)"}</option>)}</select></div>
        <div className="lg:col-span-2 flex flex-wrap items-center justify-end gap-2">
          {leg.movementType&&<Badge className={tone.badge}>{leg.movementType}</Badge>}
          {needsTrvReview(leg) && <Button variant="secondary" disabled={!validTrvReview(leg)} onClick={()=>confirmReportTrv(leg.id)}>Confirm route</Button>}
          {invalid&&<span className="text-xs text-red-600">Start must be earlier than End</span>}
          <Button variant="secondary" className="gap-1" onClick={()=>addMissingTrvAfter(leg.id)}>+ TRV after</Button>
          <Button variant="outline" className="gap-2" onClick={()=>removeLeg(leg.id)}>{leg.source==="ICS" ? <>Hide from report</> : <><IconTrash className="h-4 w-4"/> Remove</>}</Button>
        </div>
      </div>})}
      {!reportEditLegs.length && <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
        No movements stored for {fl3xxFromDate} → {fl3xxToDate}.
      </div>}
      </CardContent>
    </Card>

    <Card><CardHeader><CardTitle>Calculation Preview</CardTitle></CardHeader><CardContent className="overflow-x-auto" ref={previewRef}>
      <table className="w-full text-sm"><thead><tr className="text-left border-b border-slate-200 bg-slate-50/80">
        <th className="py-2 pr-3 whitespace-nowrap">Day (UTC)</th><th className="pr-3">Start</th><th className="pr-3">End</th>
        <th className="pr-4">From</th><th className="pr-4">To</th><th className="pr-4 whitespace-nowrap">Rate</th><th className="pr-3">Type</th>
        <th className="pr-4"><div className="flex items-center gap-2"><span>Breakfast</span><label className="inline-flex items-center gap-1 text-xs font-normal text-slate-500"><input type="checkbox" checked={allBreakfastChecked} disabled={!calc.items.length} onChange={e=>setBreakfastForAll(e.target.checked)}/><span>All</span></label></div></th>
        <th className="pr-4 whitespace-nowrap">Per-Diem (€)</th><th className="whitespace-nowrap">Reason</th>
      </tr></thead><tbody>
        {calc.items.map(it=>{const full=it.dayType==="FULL";return <tr key={it.date} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
          <td className="py-2 pr-3 whitespace-nowrap">{it.date}</td>
          <td className="pr-3 whitespace-nowrap">{full?"full day":hhmm(it.startUtc)}</td>
          <td className="pr-3 whitespace-nowrap">{full?"full day":hhmm(it.endUtc)}</td>
          <td className="pr-4"><span title={locLabel(it.from)} className="whitespace-nowrap font-medium text-slate-700">{compactLocLabel(it.from)}</span></td>
          <td className="pr-4"><span title={locLabel(it.to)} className="whitespace-nowrap font-medium text-slate-700">{compactLocLabel(it.to)}</span></td>
          <td className="pr-4"><span title={locLabel(it.rateLocation)} className="whitespace-nowrap font-semibold">{compactLocLabel(it.rateLocation)}</span></td>
          <td className="pr-3"><Badge className={it.dayType==="FULL"?"border-emerald-200 bg-emerald-50 text-emerald-700":it.dayType==="HALF"?"border-sky-200 bg-sky-50 text-sky-700":"border-slate-200 bg-slate-50 text-slate-600"}>{it.dayType}</Badge></td>
          <td className="pr-4"><input type="checkbox" checked={!!breakfastByDate[it.date]} onChange={e=>setBreakfastByDate(prev=>({...prev,[it.date]:e.target.checked}))}/></td>
          <td className="pr-4 font-semibold tabular-nums">{it.perDiemEUR.toFixed(2)}</td>
          <td className="text-slate-500 whitespace-nowrap" title={it.reason}>{compactReason(it)}</td>
        </tr>})}
      </tbody></table>
      {calc.warnings.length>0&&<div className="mt-3 text-xs text-amber-700">{calc.warnings.map((w,i)=><div key={i}>• {w}</div>)}</div>}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <div className="rounded-xl border px-3 py-2 bg-neutral-50 text-sm">
          <span className="mr-2 font-medium">Total per-diem:</span>
          <span className="font-semibold">{needsRouteReview?"Pending TRV review":`€ ${totalEUR.toFixed(2)}`}</span>
        </div>
        <Button className="gap-2" title={exportDisabledReason} disabled={!!exportDisabledReason} onClick={exportPDF}>
          Export PDF
        </Button>
      </div>
    </CardContent></Card>
  </div>
  </div>;
}
