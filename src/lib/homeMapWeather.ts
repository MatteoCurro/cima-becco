/** Current modeled conditions at the map center, not a trail forecast. */
export type HomeMapWeather={
  temp:number;label:string;
  mode:'clear'|'rain'|'snow'|'fog';
  light:'neutral'|'day'|'dawn'|'dusk'|'night';
  localTime:string|null;
  lightMix?:{dawn:number;dusk:number;night:number};
};

const rainCodes=new Set([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99]);
const snowCodes=new Set([71,73,75,77,85,86]);
const fogCodes=new Set([45,48]);
const labels=new Map<number,string>([
  [0,'Sereno'],[1,'Perlopiù sereno'],[2,'Parzialmente nuvoloso'],[3,'Coperto'],
  [45,'Nebbia'],[48,'Nebbia con brina'],
  [51,'Pioviggine'],[53,'Pioviggine'],[55,'Pioviggine'],
  [56,'Pioviggine gelata'],[57,'Pioviggine gelata'],
  [61,'Pioggia'],[63,'Pioggia'],[65,'Pioggia'],[66,'Pioggia gelata'],[67,'Pioggia gelata'],
  [71,'Neve'],[73,'Neve'],[75,'Neve'],[77,'Neve'],
  [80,'Rovesci di pioggia'],[81,'Rovesci di pioggia'],[82,'Rovesci di pioggia'],
  [85,'Rovesci di neve'],[86,'Rovesci di neve'],
  [95,'Temporale'],[96,'Temporale con grandine'],[99,'Temporale con grandine'],
]);
function object(value:unknown):Record<string,unknown>{
  return value!==null&&typeof value==='object'?value as Record<string,unknown>:{};
}
function numeric(value:unknown):number|null{
  return typeof value==='number'&&Number.isFinite(value)?value:null;
}
function clock(value:unknown):{date:string;hhmm:string;minutes:number}|null{
  if(typeof value!=='string')return null;
  const parsed=/^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d)?$/.exec(value);
  return parsed?{date:parsed[1],hhmm:parsed[2],minutes:Number(parsed[2].slice(0,2))*60+Number(parsed[2].slice(3))}:null;
}
function sameDay(values:unknown,current:{date:string}){
  return Array.isArray(values)?values.map(clock).find(v=>v?.date===current.date):undefined;
}
export function parseHomeMapWeather(raw:unknown):HomeMapWeather|null{
  const result=object(raw),current=object(result.current),daily=object(result.daily);
  const temp=numeric(current.temperature_2m);
  if(temp===null)return null;
  const weatherCode=numeric(current.weather_code);
  const snow=(numeric(current.snowfall)??0)>0||(weatherCode!==null&&snowCodes.has(weatherCode));
  const rain=(numeric(current.precipitation)??0)>0||(weatherCode!==null&&rainCodes.has(weatherCode));
  const fog=weatherCode!==null&&fogCodes.has(weatherCode);
  const mode=snow?'snow':rain?'rain':fog?'fog':'clear';
  const fallbackLabel=snow?'Neve':rain?'Precipitazioni':fog?'Nebbia':'Condizioni non disponibili';
  const knownLabel=weatherCode===null?undefined:labels.get(weatherCode);
  const label=snow&&(weatherCode===null||!snowCodes.has(weatherCode))?'Neve':
    rain&&(weatherCode===null||!rainCodes.has(weatherCode))?'Precipitazioni':knownLabel??fallbackLabel;
  const now=clock(current.time),isDay=numeric(current.is_day);
  let light:HomeMapWeather['light']=isDay===0?'night':isDay===1?'day':'neutral';
  let lightMix:HomeMapWeather['lightMix'];
  if(now){
    const sunrise=sameDay(daily.sunrise,now),sunset=sameDay(daily.sunset,now);
    if(sunrise&&sunset&&sunrise.minutes<sunset.minutes){
      const afterRise=now.minutes-sunrise.minutes,beforeSet=sunset.minutes-now.minutes;
      // Ramp between the night, golden hour and clear basemap using the
      // provider's local clock and that cell's own solar event timestamps.
      const unit=(x:number)=>Math.max(0,Math.min(1,x));
      const night=1-unit((Math.min(afterRise,beforeSet)+35)/35);
      lightMix={night,dawn:afterRise<beforeSet?(1-night)*(1-unit(afterRise/42)):0,
        dusk:beforeSet<afterRise?(1-night)*(1-unit(beforeSet/42)):0};
      light=afterRise < -30 || beforeSet < -30?'night':
        afterRise<38?'dawn':beforeSet<38?'dusk':'day';
    }
  }
  return {temp,label,mode,light,localTime:now?.hhmm??null,...(lightMix?{lightMix}:{})};
}

export type HomeWeatherReading={key:string;data:HomeMapWeather|null;error?:boolean};

/** Refresh in place without flashing or carrying a previous location's reading into the chip. */
export function beginHomeWeatherRefresh(previous:HomeWeatherReading|null,key:string):HomeWeatherReading {
  if(previous?.key===key&&previous.data&&!previous.error)return previous;
  return {key,data:null};
}
