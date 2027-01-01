import type {ReactNode} from 'react';
import {useAtlasEditorialPublished} from '../lib/atlasEditorialPublished';
import {EditorContentView} from '../lib/editorContentRender';
import {normalizeDescriptionDocument} from '../lib/cmsRichDescription';

type Data=NonNullable<ReturnType<typeof useAtlasEditorialPublished>['data']>;

/** Only the resolved dossier's exact canonical path may consume its overlay. */
export function useExactEditorialDescription(category:string,expectedPath:string){
 const {path,data}=useAtlasEditorialPublished(category);
 return path===expectedPath&&data?.description?.trim()?data:null;
}
export function ExactEditorialDescription({data,fallback,className}:{data:Data|null;fallback?:ReactNode;className?:string}){
 if(!data?.description?.trim())return <>{fallback}</>;
 if(data.document)try{
  const doc=normalizeDescriptionDocument(data.document);
  if(doc.description===data.description.trim()&&doc.document)
   return <div className={['cb-news-rich-body',className].filter(Boolean).join(' ')}><EditorContentView value={doc.document}/></div>;
 }catch{/* The approved plain-text projection is authoritative. */}
 return <>{data.description.split(/\n\s*\n/).map((text,index)=><p key={index} className={className}>{text}</p>)}</>;
}
