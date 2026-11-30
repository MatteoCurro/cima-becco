import {commonsPhotoSrc} from './climbingPhotoTopos';

export type ApprovedClimbingCover={
  siteSlug:string;anchorTopoFile?:string;
  commonsFile:string;role:'exact-site'|'local-rock-context';depicted:string;
  author:string;license:'CC0-1.0'|'CC-BY-SA-4.0'|'Public-Domain';
  licenseUrl:string;sourcePageUrl:string;evidenceUrl:string;reviewMethod:string;
};
export type ApprovedClimbingCovers={
 schema:'cimabecco.climbing-cover-photos-approved.v1';qualityGate:'G1';
 seoIndexable:false;reviewedAt:string;photos:ApprovedClimbingCover[];
};
const validLicenses=new Set(['CC0-1.0','CC-BY-SA-4.0','Public-Domain']);
export function parseApprovedClimbingCovers(doc:unknown):ApprovedClimbingCovers{
 const data=doc as Partial<ApprovedClimbingCovers>;
 if(!data||data.schema!=='cimabecco.climbing-cover-photos-approved.v1'||
   data.qualityGate!=='G1'||data.seoIndexable!==false||!data.reviewedAt||
   !Array.isArray(data.photos))throw Error('Copertine non approvate');
 const siteKeys=new Set<string>();
 for(const photo of data.photos){
   if(!photo||!photo.siteSlug||!/^[a-z0-9-]+$/.test(photo.siteSlug)||
     siteKeys.has(photo.siteSlug)||
     !photo.commonsFile||photo.commonsFile.includes('/')||photo.commonsFile.includes('\\')||
     !['exact-site','local-rock-context'].includes(photo.role)||
     !validLicenses.has(photo.license)||!photo.author||
     !photo.depicted||!photo.reviewMethod||
     !photo.licenseUrl.startsWith('https://creativecommons.org/')||
     !photo.sourcePageUrl.startsWith('https://commons.wikimedia.org/wiki/File:')||
     !photo.evidenceUrl.startsWith('https://'))
       throw Error('Foto copertina senza verifica di soggetto o licenza');
   if(photo.anchorTopoFile&&!photo.anchorTopoFile.endsWith('.jpg'))
      throw Error('Anchor fotografico non valido');
   siteKeys.add(photo.siteSlug);
 }
 return data as ApprovedClimbingCovers;
}
export async function loadApprovedClimbingCovers():Promise<ApprovedClimbingCovers|null>{
 const res=await fetch(import.meta.env.BASE_URL+'data/atlas/climbing-cover-photos-approved-v1.json');
 if(res.status===404)return null;
 if(!res.ok)throw Error('Copertine non disponibili');
 return parseApprovedClimbingCovers(await res.json());
}
export function coverSrc(cover:ApprovedClimbingCover,width=960){return commonsPhotoSrc(cover.commonsFile,width);}
