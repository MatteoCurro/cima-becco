/**
 * Shared map-stage substitute for index datasets without verifiable GPS.
 * A map of unrelated points would be worse than an explicit empty stage.
 * Layout deliberately matches the 2D map panel of all Atlas indexes.
 */
export function AtlasIndexMapFallback({
 title,description,glyph='⌁',
}:{
 title:string;description:string;glyph?:string;
}){
 return <aside className="cb-atlas-list-map cb-tf-map-unavailable"
   aria-label={'Cartografia non disponibile per '+title}>
   <span className="cb-tf-no-map-glyph" aria-hidden="true">{glyph}</span>
   <span className="cb-atlas-eyebrow">ATLANTE / DATI GEOGRAFICI</span>
   <h2>{title}</h2>
   <p>{description}</p>
   <p>Non mostriamo coordinate, geometrie o percorsi dedotti da semplici nomi.</p>
 </aside>;
}
