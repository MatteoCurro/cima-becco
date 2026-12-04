import {fireEvent,render,screen,within} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,test} from 'vitest';
import {fromTiptapEditorContent,parseEditorContent} from '../lib/editorContent';
import {EditorContentView} from '../lib/editorContentRender';
import {EditorContentSpike} from './EditorContentSpike';

test('prova news → salvataggio V1 → rendering statico e campo corso esterno, con rifiuto dati non ammessi', () => {
  render(<EditorContentSpike />);
  fireEvent.change(screen.getByLabelText('Titolo di sezione'),{target:{value:'Notizia di prova'}});
  fireEvent.change(screen.getByLabelText('Paragrafo'),{target:{value:'Allenamento del gruppo'}});
  fireEvent.click(screen.getByRole('button',{name:'Salva prova'}));
  const preview = screen.getByRole('region',{name:'Anteprima salvata'});
  expect(within(preview).getByRole('heading',{level:2}).textContent).toBe('Notizia di prova');
  fireEvent.change(screen.getByLabelText('Tipo'),{target:{value:'course'}});
  fireEvent.click(screen.getByRole('button',{name:'Salva prova'}));
  expect(within(preview).getByText('Posti disponibili: non indicati')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Posti disponibili'),{target:{value:'0'}});
  fireEvent.click(screen.getByRole('button',{name:'Salva prova'}));
  expect(within(preview).getByText('Posti disponibili: 0')).toBeTruthy();

  const body = fromTiptapEditorContent({type:'doc',content:[
    {type:'heading',attrs:{level:2},content:[{type:'text',text:'News'}]},
    {type:'orderedList',attrs:{start:1,type:null},content:[{type:'listItem',content:[
      {type:'paragraph',content:[{type:'text',text:'<marcatore>',marks:[
        {type:'link',attrs:{href:'/palestre/',target:null,rel:null,class:null,title:null}},
      ]}]},
    ]}]},
    {type:'mediaRef',attrs:{mediaId:'approved_photo_001'}},
    {type:'mediaRef',attrs:{mediaId:'unavailable'}},
  ]});
  const saved = JSON.stringify(body);
  const loaded = parseEditorContent(JSON.parse(saved));
  expect(loaded).toEqual(body);
  const html = renderToStaticMarkup(<EditorContentView value={loaded} resolveMedia={id => id === 'approved_photo_001'
    ? {src:'/media/gyms/king-rock-verona/foto-demo.webp',alt:'Foto approvata'} : undefined} />);
  expect(html).toContain('<h2>');
  expect(html).toContain('<ol>');
  expect(html).toContain('href="/palestre/"');
  expect(html).toContain('&lt;marcatore&gt;');
  expect(html).toContain('alt="Foto approvata"');
  expect(html.match(/<img\b/g)?.length).toBe(1);

  const withBlock = (block: unknown) => ({version:1,body:{type:'doc',content:[block]}});
  const withLink = (href: string) => withBlock({type:'paragraph',content:[{type:'text',text:'link',
    marks:[{type:'link',attrs:{href}}]}]});
  expect(() => parseEditorContent({version:1,body:'<script>...</script>'})).toThrow();
  expect(() => parseEditorContent(withBlock({type:'html',attrs:{html:'<b>x</b>'}}))).toThrow();
  expect(() => parseEditorContent(withBlock({type:'image',attrs:{src:'https://example.test/x.webp'}}))).toThrow();
  expect(() => parseEditorContent(withBlock({type:'mediaRef',attrs:{mediaId:'known',src:'/raw.webp'}}))).toThrow();
  for (const href of ['javascript:alert(1)','data:text/html,x','//host.test','/%2fhost.test','/a/%2e%2e/b','https://user@host.test/'])
    expect(() => parseEditorContent(withLink(href))).toThrow();
  expect(() => parseEditorContent(withLink('https://example.test/corso'))).not.toThrow();
  expect(renderToStaticMarkup(<EditorContentView value={withLink('javascript:alert(1)')} />)).toBe('');
});
