import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {AtlasV2FieldsPanel} from './AtlasV2FieldsPanel';
import type {AtlasFieldSpec} from '../lib/atlasV2Cms';
const base={min_value:null,max_value:null,max_length:300,position:100,source_value:null} as const;
describe('dynamic CMS fields',()=>{
 it('generates groups, decimal fields, absent fields and read-only inventory from specs',()=>{
 const specs:AtlasFieldSpec[]=[
 {...base,field_key:'fact:elevation',path:['facts','elevationM','value'],label:'Altitudine',value_type:'number',group:'Geografia',unit:'m',source_value:3342},
 {...base,field_key:'fact:height',path:['height','metres'],label:'Altezza parete',value_type:'number',group:'Caratteristiche',unit:'m',step:0.01,source_value:4.5},
 {...base,field_key:'fact:wifi',path:['facts','wifi','value'],label:'Wi-Fi',value_type:'boolean',group:'Servizi e accessibilità'},
 {...base,field_key:'fact:future',path:['future'],label:'Nuovo metadato importato',value_type:'text',group:'Gruppo futuro',source_value:'dato'}
 ];
 const html=renderToStaticMarkup(<AtlasV2FieldsPanel specs={specs} fields={{}} inventory={[{path:['sourceIds','osm'],type:'string',populated:1,mapped:false}]} payload={{sourceIds:{osm:'test-id'}}} onChange={()=>{}} onSave={()=>{}} onDiscard={()=>{}} dirty={false} pending={false} richProblem="" readOnly/>);
 expect(html).toContain('Altitudine (m)');expect(html).toContain('step="0.01"');expect(html).toContain('Wi-Fi');expect(html).toContain('Non disponibile');expect(html).toContain('Gruppo futuro');expect(html).toContain('Nuovo metadato importato');expect(html).toContain('sourceIds / osm');expect(html).toContain('disabled=""');
 });
});

it('distingue servizio disponibile e valore non indicato',async()=>{
 const {render,screen,fireEvent,cleanup}=await import('@testing-library/react');
 const {vi}=await import('vitest');
 const onChange=vi.fn();
 const spec:AtlasFieldSpec={...base,field_key:'fact:wifi',path:['facts','wifi','value'],label:'Wi-Fi',value_type:'boolean',group:'Servizi e accessibilità'};
 const view=render(<AtlasV2FieldsPanel specs={[spec]} fields={{}} onChange={onChange} onSave={()=>{}} onDiscard={()=>{}} dirty={false} pending={false} richProblem=""/>);
 fireEvent.click(screen.getByRole('switch',{name:'Wi-Fi'}));expect(onChange).toHaveBeenCalledWith('fact:wifi',true);
 view.rerender(<AtlasV2FieldsPanel specs={[spec]} fields={{'fact:wifi':true}} onChange={onChange} onSave={()=>{}} onDiscard={()=>{}} dirty pending={false} richProblem=""/>);
 fireEvent.click(screen.getByRole('button',{name:'Non indicato'}));expect(onChange).toHaveBeenCalledWith('fact:wifi',undefined);
 cleanup();
});
