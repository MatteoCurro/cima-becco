-- Data-driven catalog: typed, reviewed semantic fields and complete observed path inventory.
-- Original payloads stay immutable; never turn raw provider metadata into an editable field automatically.
alter table cima_atlas_v2_private.editable_field_registry add column if not exists field_group text not null default 'Dati tecnici';
alter table cima_atlas_v2_private.editable_field_registry add column if not exists unit text not null default '';
alter table cima_atlas_v2_private.editable_field_registry add column if not exists numeric_step numeric not null default 1;
alter table cima_atlas_v2_private.editable_field_registry add column if not exists priority integer not null default 0;
insert into cima_atlas_v2_private.editable_field_registry(kind,field_key,field_path,label,value_type,min_value,max_value,max_length,field_group,unit,numeric_step,priority) values
('bivouac','manager',array['facts','manager','value'],'Gestore','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','manager',array['facts','manager','value'],'Gestore','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','operatorReported',array['facts','operatorReported','value'],'Gestore dichiarato dalla fonte','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','operatorReported',array['facts','operatorReported','value'],'Gestore dichiarato dalla fonte','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','owner',array['facts','owner','value'],'Proprietario','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','owner',array['facts','owner','value'],'Proprietario','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','ownerClassReported',array['facts','ownerClassReported','value'],'Tipo di proprietario','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','ownerClassReported',array['facts','ownerClassReported','value'],'Tipo di proprietario','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','selfManaged',array['facts','selfManaged','value'],'Autogestione','boolean',null,null,500,'Gestione e contatti','',1,20),
('refuge','selfManaged',array['facts','selfManaged','value'],'Autogestione','boolean',null,null,500,'Gestione e contatti','',1,20),
('bivouac','phone',array['facts','phone','value'],'Telefono','text',null,null,80,'Gestione e contatti','',1,20),
('refuge','phone',array['facts','phone','value'],'Telefono','text',null,null,80,'Gestione e contatti','',1,20),
('refuge','email',array['facts','email','value'],'Email','text',null,null,254,'Gestione e contatti','',1,20),
('bivouac','email',array['facts','email','value'],'Email','text',null,null,254,'Gestione e contatti','',1,20),
('refuge','addressReported',array['facts','addressReported','value'],'Indirizzo','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','addressReported',array['facts','addressReported','value'],'Indirizzo','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','openingHoursReported',array['facts','openingHoursReported','value'],'Orari di apertura','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','openingHoursReported',array['facts','openingHoursReported','value'],'Orari di apertura','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','officialFacebookCandidate',array['facts','officialFacebookCandidate','value'],'Facebook (da verificare)','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','officialFacebookCandidate',array['facts','officialFacebookCandidate','value'],'Facebook (da verificare)','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','officialInstagramCandidate',array['facts','officialInstagramCandidate','value'],'Instagram (da verificare)','text',null,null,500,'Gestione e contatti','',1,20),
('bivouac','officialInstagramCandidate',array['facts','officialInstagramCandidate','value'],'Instagram (da verificare)','text',null,null,500,'Gestione e contatti','',1,20),
('refuge','bedsTotal',array['facts','bedsTotal','value'],'Posti letto','number',0,10000,500,'Ricettività','',1,20),
('bivouac','bedsTotal',array['facts','bedsTotal','value'],'Posti letto','number',0,10000,500,'Ricettività','',1,20),
('bivouac','bedsWinter',array['facts','bedsWinter','value'],'Posti invernali','number',0,10000,500,'Ricettività','',1,20),
('refuge','bedsWinter',array['facts','bedsWinter','value'],'Posti invernali','number',0,10000,500,'Ricettività','',1,20),
('refuge','capacityReported',array['facts','capacityReported','value'],'Capienza dichiarata','number',0,10000,500,'Ricettività','',1,20),
('bivouac','capacityReported',array['facts','capacityReported','value'],'Capienza dichiarata','number',0,10000,500,'Ricettività','',1,20),
('refuge','commercialBedsReported',array['facts','commercialBedsReported','value'],'Posti letto commerciali','number',0,10000,500,'Ricettività','',1,20),
('bivouac','commercialBedsReported',array['facts','commercialBedsReported','value'],'Posti letto commerciali','number',0,10000,500,'Ricettività','',1,20),
('refuge','managerBeds',array['facts','managerBeds','value'],'Posti riservati al gestore','number',0,10000,500,'Ricettività','',1,20),
('bivouac','managerBeds',array['facts','managerBeds','value'],'Posti riservati al gestore','number',0,10000,500,'Ricettività','',1,20),
('refuge','diningSeatsReported',array['facts','diningSeatsReported','value'],'Posti a sedere','number',0,10000,500,'Ricettività','',1,20),
('bivouac','diningSeatsReported',array['facts','diningSeatsReported','value'],'Posti a sedere','number',0,10000,500,'Ricettività','',1,20),
('refuge','largeDormitoriesAvailableReported',array['facts','largeDormitoriesAvailableReported','value'],'Dormitori grandi','boolean',null,null,500,'Ricettività','',1,20),
('bivouac','largeDormitoriesAvailableReported',array['facts','largeDormitoriesAvailableReported','value'],'Dormitori grandi','boolean',null,null,500,'Ricettività','',1,20),
('refuge','sleepingBagLiner',array['facts','sleepingBagLiner','value'],'Sacco lenzuolo richiesto','boolean',null,null,500,'Ricettività','',1,20),
('bivouac','sleepingBagLiner',array['facts','sleepingBagLiner','value'],'Sacco lenzuolo richiesto','boolean',null,null,500,'Ricettività','',1,20),
('refuge','accessibility',array['facts','accessibility','value'],'Accessibilità','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','accessibility',array['facts','accessibility','value'],'Accessibilità','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','accessibleToilets',array['facts','accessibleToilets','value'],'Bagni accessibili','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','accessibleToilets',array['facts','accessibleToilets','value'],'Bagni accessibili','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','carAccessibilityReported',array['facts','carAccessibilityReported','value'],'Accessibilità in auto','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','carAccessibilityReported',array['facts','carAccessibilityReported','value'],'Accessibilità in auto','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','familyAccessibilityReported',array['facts','familyAccessibilityReported','value'],'Adatto alle famiglie','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','familyAccessibilityReported',array['facts','familyAccessibilityReported','value'],'Adatto alle famiglie','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','mountainBikeAccessibilityReported',array['facts','mountainBikeAccessibilityReported','value'],'Accessibilità in MTB','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','mountainBikeAccessibilityReported',array['facts','mountainBikeAccessibilityReported','value'],'Accessibilità in MTB','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','kitchen',array['facts','kitchen','value'],'Cucina','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','kitchen',array['facts','kitchen','value'],'Cucina','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','meals',array['facts','meals','value'],'Ristorazione','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','meals',array['facts','meals','value'],'Ristorazione','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','waterAvailableReported',array['facts','waterAvailableReported','value'],'Acqua disponibile','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','waterAvailableReported',array['facts','waterAvailableReported','value'],'Acqua disponibile','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','outsideWater',array['facts','outsideWater','value'],'Acqua esterna','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','outsideWater',array['facts','outsideWater','value'],'Acqua esterna','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','hotWater',array['facts','hotWater','value'],'Acqua calda','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','hotWater',array['facts','hotWater','value'],'Acqua calda','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','waterSourceTypeReported',array['facts','waterSourceTypeReported','value'],'Tipo di fonte d''acqua','text',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','waterSourceTypeReported',array['facts','waterSourceTypeReported','value'],'Tipo di fonte d''acqua','text',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','waterCertification',array['facts','waterCertification','value'],'Certificazione acqua','text',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','waterCertification',array['facts','waterCertification','value'],'Certificazione acqua','text',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','electricity',array['facts','electricity','value'],'Elettricità','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','electricity',array['facts','electricity','value'],'Elettricità','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','solarPower',array['facts','solarPower','value'],'Energia solare','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','solarPower',array['facts','solarPower','value'],'Energia solare','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','generatorPower',array['facts','generatorPower','value'],'Generatore','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','generatorPower',array['facts','generatorPower','value'],'Generatore','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','hydropower',array['facts','hydropower','value'],'Energia idroelettrica','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','hydropower',array['facts','hydropower','value'],'Energia idroelettrica','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','pets',array['facts','pets','value'],'Animali ammessi','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','pets',array['facts','pets','value'],'Animali ammessi','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','wifi',array['facts','wifi','value'],'Wi-Fi','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','wifi',array['facts','wifi','value'],'Wi-Fi','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','cardPayments',array['facts','cardPayments','value'],'Pagamento con carta','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','cardPayments',array['facts','cardPayments','value'],'Pagamento con carta','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','defibrillator',array['facts','defibrillator','value'],'Defibrillatore','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','defibrillator',array['facts','defibrillator','value'],'Defibrillatore','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','showers',array['facts','showers','value'],'Docce','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','showers',array['facts','showers','value'],'Docce','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','sharedToiletsReported',array['facts','sharedToiletsReported','value'],'Bagni condivisi','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','sharedToiletsReported',array['facts','sharedToiletsReported','value'],'Bagni condivisi','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','toiletsInRoomsReported',array['facts','toiletsInRoomsReported','value'],'Bagni in camera','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','toiletsInRoomsReported',array['facts','toiletsInRoomsReported','value'],'Bagni in camera','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','culturalServiceReported',array['facts','culturalServiceReported','value'],'Servizi culturali','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','culturalServiceReported',array['facts','culturalServiceReported','value'],'Servizi culturali','boolean',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','mobileProviderReported',array['facts','mobileProviderReported','value'],'Operatore telefonico','text',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','mobileProviderReported',array['facts','mobileProviderReported','value'],'Operatore telefonico','text',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','mobileSignalQualityReported',array['facts','mobileSignalQualityReported','value'],'Qualità segnale mobile','text',null,null,500,'Servizi e accessibilità','',1,20),
('bivouac','mobileSignalQualityReported',array['facts','mobileSignalQualityReported','value'],'Qualità segnale mobile','text',null,null,500,'Servizi e accessibilità','',1,20),
('refuge','yearBuilt',array['facts','yearBuilt','value'],'Anno di costruzione','number',0,2100,500,'Edificio e ambiente','',1,20),
('bivouac','yearBuilt',array['facts','yearBuilt','value'],'Anno di costruzione','number',0,2100,500,'Edificio e ambiente','',1,20),
('refuge','yearRebuilt',array['facts','yearRebuilt','value'],'Anno di ristrutturazione','number',0,2100,500,'Edificio e ambiente','',1,20),
('bivouac','yearRebuilt',array['facts','yearRebuilt','value'],'Anno di ristrutturazione','number',0,2100,500,'Edificio e ambiente','',1,20),
('refuge','heatingTypeReported',array['facts','heatingTypeReported','value'],'Riscaldamento','text',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','heatingTypeReported',array['facts','heatingTypeReported','value'],'Riscaldamento','text',null,null,500,'Edificio e ambiente','',1,20),
('refuge','buildingMainBodyReported',array['facts','buildingMainBodyReported','value'],'Edificio principale','text',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','buildingMainBodyReported',array['facts','buildingMainBodyReported','value'],'Edificio principale','text',null,null,500,'Edificio e ambiente','',1,20),
('refuge','secondaryBuildingBodyReported',array['facts','secondaryBuildingBodyReported','value'],'Edificio secondario','text',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','secondaryBuildingBodyReported',array['facts','secondaryBuildingBodyReported','value'],'Edificio secondario','text',null,null,500,'Edificio e ambiente','',1,20),
('refuge','energyClassReported',array['facts','energyClassReported','value'],'Classe energetica','text',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','energyClassReported',array['facts','energyClassReported','value'],'Classe energetica','text',null,null,500,'Edificio e ambiente','',1,20),
('refuge','iso14001',array['facts','iso14001','value'],'ISO 14001','boolean',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','iso14001',array['facts','iso14001','value'],'ISO 14001','boolean',null,null,500,'Edificio e ambiente','',1,20),
('refuge','recyclingSystemReported',array['facts','recyclingSystemReported','value'],'Raccolta differenziata','boolean',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','recyclingSystemReported',array['facts','recyclingSystemReported','value'],'Raccolta differenziata','boolean',null,null,500,'Edificio e ambiente','',1,20),
('refuge','rainWaterManagementReported',array['facts','rainWaterManagementReported','value'],'Gestione acqua piovana','boolean',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','rainWaterManagementReported',array['facts','rainWaterManagementReported','value'],'Gestione acqua piovana','boolean',null,null,500,'Edificio e ambiente','',1,20),
('refuge','wastewaterDrainTypeReported',array['facts','wastewaterDrainTypeReported','value'],'Scarico acque reflue','text',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','wastewaterDrainTypeReported',array['facts','wastewaterDrainTypeReported','value'],'Scarico acque reflue','text',null,null,500,'Edificio e ambiente','',1,20),
('refuge','protectedAreaName',array['facts','protectedAreaName','value'],'Area protetta','text',null,null,500,'Edificio e ambiente','',1,20),
('bivouac','protectedAreaName',array['facts','protectedAreaName','value'],'Area protetta','text',null,null,500,'Edificio e ambiente','',1,20),
('refuge','elevation',array['facts','elevationM','value'],'Altitudine','number',-500,9000,500,'Geografia','m',1,20),
('lake','elevation',array['facts','elevationM','value'],'Altitudine','number',-500,9000,500,'Geografia','m',1,20),
('summit','elevation',array['facts','elevationM','value'],'Altitudine','number',-500,9000,500,'Geografia','m',1,20),
('pass','elevation',array['facts','elevationM','value'],'Altitudine','number',-500,9000,500,'Geografia','m',1,20),
('bivouac','elevation',array['facts','elevationM','value'],'Altitudine','number',-500,9000,500,'Geografia','m',1,20),
('refuge','localityNameReported',array['facts','localityNameReported','value'],'Località','text',null,null,500,'Geografia','',1,20),
('bivouac','localityNameReported',array['facts','localityNameReported','value'],'Località','text',null,null,500,'Geografia','',1,20),
('refuge','municipalityNameReported',array['facts','municipalityNameReported','value'],'Comune dichiarato','text',null,null,500,'Geografia','',1,20),
('bivouac','municipalityNameReported',array['facts','municipalityNameReported','value'],'Comune dichiarato','text',null,null,500,'Geografia','',1,20),
('bivouac','provinceReported',array['facts','provinceReported','value'],'Provincia dichiarata','text',null,null,500,'Geografia','',1,20),
('refuge','provinceReported',array['facts','provinceReported','value'],'Provincia dichiarata','text',null,null,500,'Geografia','',1,20),
('refuge','regionReported',array['facts','regionReported','value'],'Regione dichiarata','text',null,null,500,'Geografia','',1,20),
('bivouac','regionReported',array['facts','regionReported','value'],'Regione dichiarata','text',null,null,500,'Geografia','',1,20),
('refuge','mountainGroupNameReported',array['facts','mountainGroupNameReported','value'],'Gruppo montuoso','text',null,null,500,'Geografia','',1,20),
('bivouac','mountainGroupNameReported',array['facts','mountainGroupNameReported','value'],'Gruppo montuoso','text',null,null,500,'Geografia','',1,20),
('bivouac','valleyName',array['facts','valleyName','value'],'Valle','text',null,null,500,'Geografia','',1,20),
('refuge','valleyName',array['facts','valleyName','value'],'Valle','text',null,null,500,'Geografia','',1,20),
('municipality','elevationReportedM',array['facts','elevationReportedM','value'],'Altitudine','number',-500,9000,500,'Geografia','m',1,20),
('municipality','altitudineTerritorioMaxM',array['facts','altitudineTerritorioMaxM','value'],'Quota massima del territorio','number',-500,9000,500,'Geografia','m',1,20),
('municipality','altitudineTerritorioMinM',array['facts','altitudineTerritorioMinM','value'],'Quota minima del territorio','number',-500,9000,500,'Geografia','m',1,20),
('municipality','superficieKm2',array['facts','superficieKm2','value'],'Superficie','number',0,1000000,500,'Geografia','km²',0.0001,20),
('municipality','provinceName',array['facts','provinceName','value'],'Provincia','text',null,null,500,'Geografia','',1,20),
('municipality','regionName',array['facts','regionName','value'],'Regione','text',null,null,500,'Geografia','',1,20),
('municipality','geographicalMacroRegionName',array['facts','geographicalMacroRegionName','value'],'Macroregione','text',null,null,500,'Geografia','',1,20),
('refuge','aliases',array['facts','aliases','value'],'Nomi alternativi','text',null,null,500,'Anagrafica','',1,20),
('bivouac','aliases',array['facts','aliases','value'],'Nomi alternativi','text',null,null,500,'Anagrafica','',1,20),
('municipality','fullOfficialName',array['facts','fullOfficialName','value'],'Denominazione ufficiale','text',null,null,500,'Anagrafica','',1,20),
('municipality','italianName',array['facts','italianName','value'],'Nome italiano','text',null,null,500,'Anagrafica','',1,20),
('municipality','localName',array['facts','localName','value'],'Nome locale','text',null,null,500,'Anagrafica','',1,20),
('cai','foundationYearReported',array['facts','foundationYearReported','value'],'Anno di fondazione','number',0,2100,500,'Anagrafica','',1,20),
('cai','regionalNameReported',array['facts','regionalNameReported','value'],'Raggruppamento regionale','text',null,null,500,'Anagrafica','',1,20),
('cai','sectionScope',array['facts','sectionScope','value'],'Ambito sezione','text',null,null,500,'Anagrafica','',1,20),
('municipality','sindacoNome',array['facts','sindacoNome','value'],'Sindaco','text',null,null,500,'Amministrazione locale','',1,20),
('municipality','carica',array['facts','carica','value'],'Carica','text',null,null,500,'Amministrazione locale','',1,20),
('municipality','dataElezione',array['facts','dataElezione','value'],'Data elezione','text',null,null,500,'Amministrazione locale','',1,20),
('municipality','mandatoInizio',array['facts','mandatoInizio','value'],'Inizio mandato','text',null,null,500,'Amministrazione locale','',1,20),
('municipality','sitoUfficiale',array['facts','sitoUfficiale','value'],'Sito ufficiale','text',null,null,500,'Amministrazione locale','',1,20),
('summit','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('lake','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('pass','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('refuge','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('bivouac','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('trail','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('ferrata','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('gym','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('cai','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('municipality','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('climbing_crag','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('climbing_sector','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('climbing_route','name',array['name'],'Nome','text',null,null,300,'Anagrafica','',1,20),
('refuge','elevation',array['elevationM'],'Altitudine','number',-500,9000,500,'Geografia','m',1,10),
('refuge','manager',array['operator'],'Gestore','text',null,null,500,'Gestione e contatti','',1,5),
('refuge','manager',array['facts','operatorReported','value'],'Gestore','text',null,null,500,'Gestione e contatti','',1,10),
('refuge','phone',array['phone'],'Telefono','text',null,null,2000,'Gestione e contatti','',1,5),
('refuge','email',array['email'],'Email','text',null,null,2000,'Gestione e contatti','',1,5),
('refuge','access',array['access'],'Accesso','text',null,null,2000,'Accesso e itinerario','',1,5),
('refuge','fee',array['fee'],'Tariffa','text',null,null,2000,'Gestione e contatti','',1,5),
('refuge','winterRoom',array['winterRoom'],'Locale invernale','text',null,null,2000,'Gestione e contatti','',1,5),
('refuge','bedsTotal',array['capacity'],'Posti letto','number',0,2000,500,'Ricettività','',1,5),
('bivouac','elevation',array['elevationM'],'Altitudine','number',-500,9000,500,'Geografia','m',1,10),
('bivouac','manager',array['operator'],'Gestore','text',null,null,500,'Gestione e contatti','',1,5),
('bivouac','manager',array['facts','operatorReported','value'],'Gestore','text',null,null,500,'Gestione e contatti','',1,10),
('bivouac','phone',array['phone'],'Telefono','text',null,null,2000,'Gestione e contatti','',1,5),
('bivouac','email',array['email'],'Email','text',null,null,2000,'Gestione e contatti','',1,5),
('bivouac','access',array['access'],'Accesso','text',null,null,2000,'Accesso e itinerario','',1,5),
('bivouac','fee',array['fee'],'Tariffa','text',null,null,2000,'Gestione e contatti','',1,5),
('bivouac','winterRoom',array['winterRoom'],'Locale invernale','text',null,null,2000,'Gestione e contatti','',1,5),
('bivouac','bedsTotal',array['capacity'],'Posti letto','number',0,2000,500,'Ricettività','',1,5),
('gym','height',array['height','metres'],'Altezza parete','number',0,100,500,'Caratteristiche','m',0.01,20),
('gym','heightKind',array['height','kind'],'Tipologia altezza','text',null,null,500,'Caratteristiche','',1,20),
('gym','phone',array['phone'],'Telefono','text',null,null,500,'Gestione e contatti','',1,20),
('gym','email',array['email'],'Email','text',null,null,500,'Gestione e contatti','',1,20),
('ferrata','gainM',array['reportedWholeTour','gainM','value'],'Dislivello positivo','number',0,15000,500,'Dati tecnici','m',1,20),
('ferrata','lossM',array['reportedWholeTour','lossM','value'],'Dislivello negativo','number',0,15000,500,'Dati tecnici','m',1,20),
('ferrata','lowestM',array['reportedWholeTour','lowestM','value'],'Quota minima','number',-500,9000,500,'Dati tecnici','m',1,20),
('ferrata','highestM',array['reportedWholeTour','highestM','value'],'Quota massima','number',-500,9000,500,'Dati tecnici','m',1,20),
('ferrata','distanceKm',array['reportedWholeTour','distanceKm','value'],'Lunghezza giro completo','number',0,1000,500,'Dati tecnici','km',0.001,20),
('ferrata','durationMin',array['reportedWholeTour','durationMin','value'],'Durata giro completo','number',0,20000,500,'Dati tecnici','min',1,20),
('ferrata','techLength',array['technicalSection','lengthM','value'],'Lunghezza tratto attrezzato','number',0,20000,500,'Dati tecnici','m',1,20),
('ferrata','techGain',array['technicalSection','gainM','value'],'Dislivello tratto attrezzato','number',0,15000,500,'Dati tecnici','m',1,20),
('ferrata','techDuration',array['technicalSection','durationMin','value'],'Durata tratto attrezzato','number',0,20000,500,'Dati tecnici','min',1,20),
('ferrata','grade',array['technicalDifficulty','originalValue'],'Difficoltà originale','text',null,null,500,'Dati tecnici','',1,20),
('ferrata','grade',array['facts','originalGrade'],'Difficoltà originale','text',null,null,500,'Dati tecnici','',1,10),
('ferrata','gradeScale',array['facts','gradeScale'],'Scala difficoltà','text',null,null,500,'Dati tecnici','',1,10),
('ferrata','gradeScale',array['technicalDifficulty','originalScale'],'Scala difficoltà','text',null,null,500,'Dati tecnici','',1,20),
('trail','caiTrailNumber',array['caiTrailNumber'],'Numero CAI','text',null,null,500,'Dati tecnici','',1,10),
('trail','network',array['network'],'Rete sentieristica','text',null,null,500,'Dati tecnici','',1,10),
('trail','sacScale',array['sacScale'],'Scala SAC','text',null,null,500,'Dati tecnici','',1,10),
('trail','viaFerrataScale',array['viaFerrataScale'],'Scala ferrata','text',null,null,500,'Dati tecnici','',1,10),
('climbing_route','quickdrawsReported',array['quickdrawsReported'],'Rinvii','number',0,200,500,'Dati tecnici','',1,10),
('climbing_route','rockTypeReported',array['rockTypeReported'],'Roccia','text',null,null,500,'Dati tecnici','',1,10),
('climbing_route','boltingTypeReported',array['boltingTypeReported'],'Chiodatura','text',null,null,500,'Dati tecnici','',1,10),
('climbing_route','orientation',array['orientationReported'],'Esposizione','text',null,null,500,'Dati tecnici','',1,10),
('climbing_crag','orientation',array['orientationReported'],'Esposizione','text',null,null,500,'Dati tecnici','',1,10),
('climbing_sector','orientation',array['orientationReported'],'Esposizione','text',null,null,500,'Dati tecnici','',1,10)
on conflict(kind,field_key,field_path) do update set label=excluded.label,value_type=excluded.value_type,min_value=excluded.min_value,max_value=excluded.max_value,max_length=excluded.max_length,field_group=excluded.field_group,unit=excluded.unit,numeric_step=excluded.numeric_step,priority=excluded.priority;
-- Existing IDs remain stable. Avoid showing a second field for the same path.
update cima_atlas_v2_private.editable_field_registry set label='Gestore (campo fonte legacy)',field_group='Provenienza e dati legacy' where kind='bivouac' and field_key='operator';
update cima_atlas_v2_private.editable_field_registry set label='Capienza (campo fonte legacy)',field_group='Provenienza e dati legacy' where kind='bivouac' and field_key='capacity';
create table if not exists cima_atlas_v2_private.observed_field_catalog(
 kind text not null, field_path text[] not null, json_type text not null, populated bigint not null, primary key(kind,field_path,json_type)
);
alter table cima_atlas_v2_private.observed_field_catalog enable row level security;
revoke all on cima_atlas_v2_private.observed_field_catalog from public,anon,authenticated;
-- Enumerate actual object paths, including arrays as typed containers (not unstable array indices).
create or replace function cima_atlas_v2_private.refresh_observed_field_catalog() returns void language plpgsql set search_path='' as $$
begin
 delete from cima_atlas_v2_private.observed_field_catalog;
 insert into cima_atlas_v2_private.observed_field_catalog
 with recursive walk(kind,path,value,depth) as (
 select e.kind,array[]::text[],d.payload,0 from cima_atlas_v2_private.entity_data d join public.cima_atlas_entities e using(entity_id)
 union all select w.kind,w.path||j.key,j.value,w.depth+1 from walk w cross join lateral jsonb_each(case when jsonb_typeof(w.value)='object' then w.value else '{}'::jsonb end) j
 where w.depth<5 and (w.depth=0 or w.path[1] not in ('sourceIds','factProvenance','quality','provenance','attribution','source','external_fields'))
 )
 select kind,path,jsonb_typeof(value),count(*) from walk where depth>0 group by 1,2,3;
end;$$;
revoke all on function cima_atlas_v2_private.refresh_observed_field_catalog() from public,anon,authenticated;
select cima_atlas_v2_private.refresh_observed_field_catalog();
-- Prefer actual source values, then the best existing source container, then registered default.
create or replace function cima_cms_private.atlas_v2_field_specs(p_kind text,p_atlas_id text)
returns table(field_key text,path text[],label text,value_type text,min_value numeric,max_value numeric,max_length integer,source_value jsonb,"position" integer)
language sql stable set search_path='' as $$
 with source as (select d.payload from cima_atlas_v2_private.entity_data d join public.cima_atlas_entities e using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id),
 specs as (
 select 'section:'||s.section_key as field_key,s.field_path,s.label,'text'::text as value_type,null::numeric as min_value,null::numeric as max_value,12000 as max_length,s.position,0 as priority
 from cima_atlas_v2_private.section_registry s where s.kind=p_kind and s.section_key<>'description'
 union all
 select 'fact:'||f.field_key,f.field_path,f.label,f.value_type,f.min_value,f.max_value,f.max_length,100,f.priority from cima_atlas_v2_private.editable_field_registry f where f.kind=p_kind
 ), eligible as (
 select s.*, source.payload#>s.field_path as source_value,
 row_number() over(partition by s.field_key order by
 case when jsonb_typeof(source.payload#>s.field_path) not in ('null') then 0 else 1 end,
 case when cardinality(s.field_path)>1 and jsonb_typeof(source.payload#>s.field_path[1:cardinality(s.field_path)-1])='object' then 0
 when cardinality(s.field_path)>1 and jsonb_typeof(source.payload#>s.field_path[1:cardinality(s.field_path)-2])='object' then 1
 when cardinality(s.field_path)=1 then 2 else 3 end,s.priority desc,s.field_path) as rank
 from specs s cross join source
 where (source.payload#>s.field_path is null or jsonb_typeof(source.payload#>s.field_path)='null' or jsonb_typeof(source.payload#>s.field_path)=case s.value_type when 'text' then 'string' else s.value_type end)
 )
 select field_key,field_path,label,value_type,min_value,max_value,max_length,source_value,position from eligible where rank=1 order by position,label
$$;
create or replace function cima_cms_private.atlas_v2_fields_read(p_kind text,p_atlas_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if not exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id) then return null;end if;
 return jsonb_build_object('specs',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('group',coalesce(f.field_group,'Sezioni testuali'),'unit',coalesce(f.unit,''),'step',coalesce(f.numeric_step,1),'source_url',case when cardinality(s.path)>1 then d.payload#>> (s.path[1:cardinality(s.path)-1]||array['sourceUrl']) else null end) order by s."position",s.label)
 from cima_cms_private.atlas_v2_field_specs(p_kind,p_atlas_id) s
 left join cima_atlas_v2_private.editable_field_registry f on f.kind=p_kind and 'fact:'||f.field_key=s.field_key and f.field_path=s.path
 join public.cima_atlas_entities e on e.kind=p_kind and e.atlas_id=p_atlas_id join cima_atlas_v2_private.entity_data d on d.entity_id=e.entity_id),'[]'::jsonb),
 'snapshots',coalesce((select jsonb_object_agg(q.id::text,cima_cms_private.atlas_v2_revision_fields(q.id)) from (select r.id from cima_cms_private.revisions r where r.kind=p_kind and r.atlas_id=p_atlas_id order by revision_no desc limit 200) q),'{}'::jsonb),
 'inventory',coalesce((select jsonb_agg(jsonb_build_object('path',c.field_path,'type',c.json_type,'populated',c.populated,'mapped',exists(select 1 from cima_atlas_v2_private.editable_field_registry f where f.kind=p_kind and f.field_path=c.field_path) or exists(select 1 from cima_atlas_v2_private.section_registry s where s.kind=p_kind and s.field_path=c.field_path)) order by c.field_path,c.json_type) from cima_atlas_v2_private.observed_field_catalog c where c.kind=p_kind),'[]'::jsonb));
end;$$;
create or replace function cima_cms_private.atlas_v2_fields_save(p_kind text,p_atlas_id text,p_expected uuid,p_content jsonb,p_fields jsonb)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare v_key text;v_value jsonb;v_spec record;v_result record;v_step numeric;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_fields is null or jsonb_typeof(p_fields)<>'object' or octet_length(p_fields::text)>65536 then raise exception 'invalid fields';end if;
 if not exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind=p_kind and e.atlas_id=p_atlas_id) then raise exception 'unknown candidate';end if;
 for v_key,v_value in select key,value from jsonb_each(p_fields) loop
 select * into v_spec from cima_cms_private.atlas_v2_field_specs(p_kind,p_atlas_id) s where s.field_key=v_key;
 if not found then raise exception 'unknown editable field: %',v_key;end if;
 if jsonb_typeof(v_value)='null' then continue;end if;
 select coalesce((select numeric_step from cima_atlas_v2_private.editable_field_registry f where f.kind=p_kind and 'fact:'||f.field_key=v_key and f.field_path=v_spec.path),1) into v_step;
 if v_spec.value_type='text' then
 if jsonb_typeof(v_value)<>'string' or length(btrim(v_value#>>'{}')) not between 1 and v_spec.max_length then raise exception 'invalid text field: %',v_key;end if;
 if v_key in ('fact:email') and (v_value#>>'{}') !~ '^[^@[:space:]]+@[^@[:space:]]+
 elsif v_spec.value_type='number' then
 if jsonb_typeof(v_value)<>'number' or (v_value::text)::numeric not between v_spec.min_value and v_spec.max_value or mod((v_value::text)::numeric,v_step)<>0 then raise exception 'invalid number field: %',v_key;end if;
 elsif jsonb_typeof(v_value)<>'boolean' then raise exception 'invalid boolean field: %',v_key;end if;
 end loop;
 select * into v_result from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected,p_content,null);
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_result.revision_id,p_fields);
 return query select v_result.kind,v_result.atlas_id,v_result.revision_id,v_result.revision_no,v_result.content,v_result.updated_at;
end;$$;
 then raise exception 'invalid email';end if;
 if v_key in ('fact:sitoUfficiale','fact:officialFacebookCandidate','fact:officialInstagramCandidate') and (v_value#>>'{}') !~ '^https://[^[:space:]@]+
 elsif v_spec.value_type='number' then
 if jsonb_typeof(v_value)<>'number' or (v_value::text)::numeric not between v_spec.min_value and v_spec.max_value or mod((v_value::text)::numeric,v_step)<>0 then raise exception 'invalid number field: %',v_key;end if;
 elsif jsonb_typeof(v_value)<>'boolean' then raise exception 'invalid boolean field: %',v_key;end if;
 end loop;
 select * into v_result from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected,p_content,null);
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_result.revision_id,p_fields);
 return query select v_result.kind,v_result.atlas_id,v_result.revision_id,v_result.revision_no,v_result.content,v_result.updated_at;
end;$$;
 then raise exception 'invalid URL';end if;
 elsif v_spec.value_type='number' then
 if jsonb_typeof(v_value)<>'number' or (v_value::text)::numeric not between v_spec.min_value and v_spec.max_value or mod((v_value::text)::numeric,v_step)<>0 then raise exception 'invalid number field: %',v_key;end if;
 elsif jsonb_typeof(v_value)<>'boolean' then raise exception 'invalid boolean field: %',v_key;end if;
 end loop;
 select * into v_result from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected,p_content,null);
 insert into cima_atlas_v2_private.revision_fields(revision_id,fields) values(v_result.revision_id,p_fields);
 return query select v_result.kind,v_result.atlas_id,v_result.revision_id,v_result.revision_no,v_result.content,v_result.updated_at;
end;$$;
-- Read-only account directory. No password hashes, tokens, auth metadata or role mutations.
create or replace function cima_cms_private.admin_users_page(p_search text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_offset is null or p_offset<0 or p_offset>1000000 or length(coalesce(p_search,''))>100 then raise exception 'invalid pagination';end if;
 with matching as (
 select u.id,coalesce(nullif(p.display_name,''),nullif(pr.username,''),'Account senza nome') as name,u.email,u.created_at,u.last_sign_in_at,
 u.email_confirmed_at is not null as verified,coalesce(p.is_public,false) as public_profile,exists(select 1 from public.cima_admins a where a.user_id=u.id) as administrator,
 (u.banned_until is not null and u.banned_until>now()) as suspended
 from auth.users u left join public.cima_public_profiles p on p.user_id=u.id left join public.profiles pr on pr.id=u.id
 where u.deleted_at is null and (coalesce(btrim(p_search),'')='' or position(lower(btrim(p_search)) in lower(concat_ws(' ',u.email,p.display_name,pr.username,u.id::text)))>0)
 ), page as (select * from matching order by created_at desc,id limit 30 offset p_offset)
 select jsonb_build_object('total',(select count(*) from matching),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;
 return result;
end;$$;
create or replace function public.cima_admin_users_page(p_search text default '',p_offset integer default 0) returns jsonb language sql stable set search_path='' as $$select cima_cms_private.admin_users_page(p_search,p_offset)$$;
revoke all on function cima_cms_private.admin_users_page(text,integer),public.cima_admin_users_page(text,integer) from public,anon;
grant execute on function cima_cms_private.admin_users_page(text,integer),public.cima_admin_users_page(text,integer) to authenticated;
