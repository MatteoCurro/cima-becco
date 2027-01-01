export const editorialSeedId: string;
export function isEditorialPath(path: unknown): path is string;
type Cover = {url:string;author:string;license:string;caption:string;role:string;credit?:{title:string;sourceUrl:string;licenseUrl:string;changes:string|null};routes:[]};
type EditorialIntro = {description:string|null;document?:unknown;photos?:unknown};
export function selectEditorialCover(photos:unknown): Cover | undefined;
export function selectMissingClimbingCover(photos:unknown,selectedKind:string,hasNativeCover:boolean,hasTopo:boolean): Cover | undefined;
export function readEditorialSeed(node:Element|null,path:string): (EditorialIntro & {contacts:{};photos:Cover[];relations:[]}) | null;
export function editorialSeedTag(path:string,value:EditorialIntro):string;
