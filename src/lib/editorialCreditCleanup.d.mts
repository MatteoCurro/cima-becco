export function cleanEditorialCreditText<T extends string|null|undefined>(value:T,kind:string,provider?:string):T;
export const CREDIT_GROUPS:Readonly<Record<string,{label:string;kinds:string[]}>>;
export function sourceCreditsHref(category:string,base?:string):string;
