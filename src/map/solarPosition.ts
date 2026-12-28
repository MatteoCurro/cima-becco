// Solar position from Julian date and geographic coordinates, degrees from north.
const rad=Math.PI/180, day=86400000, julian1970=2440588, julian2000=2451545;
export function solarPosition(date:Date,lat:number,lng:number){
  const d=date.valueOf()/day-.5+julian1970-julian2000;
  const mean=rad*(357.5291+.98560028*d);
  const centre=rad*(1.9148*Math.sin(mean)+.02*Math.sin(2*mean)+.0003*Math.sin(3*mean));
  const ecliptic=mean+centre+rad*102.9372+Math.PI;
  const obliquity=rad*23.4397;
  const declination=Math.asin(Math.sin(ecliptic)*Math.sin(obliquity));
  const rightAscension=Math.atan2(Math.sin(ecliptic)*Math.cos(obliquity),Math.cos(ecliptic));
  const hour=rad*(280.16+360.9856235*d+lng)-rightAscension;
  const latitude=lat*rad;
  const altitude=Math.asin(Math.sin(latitude)*Math.sin(declination)+Math.cos(latitude)*Math.cos(declination)*Math.cos(hour));
  const azimuth=(Math.atan2(Math.sin(hour),Math.cos(hour)*Math.sin(latitude)-Math.tan(declination)*Math.cos(latitude))/rad+180+360)%360;
  return {azimuth,altitude:altitude/rad};
}
