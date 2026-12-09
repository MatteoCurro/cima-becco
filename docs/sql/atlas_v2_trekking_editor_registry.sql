-- Restore the source-aware editor for existing trekking project/stage dossiers.
insert into cima_atlas_v2_private.editable_field_registry(kind,field_key,field_path,label,value_type,min_value,max_value,max_length,field_group,unit,numeric_step,priority) values
 ('trekking','title',array['title'],'Titolo','text',null,null,280,'Anagrafica','',1,10),
 ('trekking','region',array['region'],'Territorio','text',null,null,280,'Anagrafica','',1,10),
 ('trekking','from',array['from'],'Partenza documentata','text',null,null,280,'Tappa','',1,0),
 ('trekking','to',array['to'],'Arrivo documentato','text',null,null,280,'Tappa','',1,0),
 ('trekking','reportedDifficulty',array['reportedDifficulty'],'Difficoltà riportata','text',null,null,160,'Dati tecnici della fonte','',1,0),
 ('trekking','reportedDistanceKm',array['reportedDistanceKm'],'Distanza riportata','number',0,1000,200,'Dati tecnici della fonte','km',0.01,0),
 ('trekking','reportedDurationMinutes',array['reportedDurationMinutes'],'Durata riportata','number',0,10080,200,'Dati tecnici della fonte','min',1,0),
 ('trekking','reportedGainM',array['reportedGainM'],'Salita riportata','number',0,20000,200,'Dati tecnici della fonte','m',1,0),
 ('trekking','reportedLossM',array['reportedLossM'],'Discesa riportata','number',0,20000,200,'Dati tecnici della fonte','m',1,0),
 ('trekking','publishedStages',array['metrics','publishedStages'],'Tappe dichiarate dalla fonte','number',1,10000,200,'Progetto','',1,0),
 ('trekking','publishedStart',array['metrics','publishedStart'],'Partenza del progetto','text',null,null,280,'Progetto','',1,0),
 ('trekking','publishedEnd',array['metrics','publishedEnd'],'Arrivo del progetto','text',null,null,280,'Progetto','',1,0)
 on conflict do nothing;
insert into cima_atlas_v2_private.section_registry(kind,section_key,field_path,label,position) values
 ('trekking','description',array['description'],'Descrizione',0),
 ('trekking','planning',array['editorial','planning'],'Pianificazione',10),
 ('trekking','sourceDiscrepancy',array['editorial','sourceDiscrepancy'],'Nota sulle differenze fra fonti',20)
 on conflict do nothing;
