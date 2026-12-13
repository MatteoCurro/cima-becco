import { describe, expect, it } from 'vitest';
import { caiBoardToFeed } from './caiBoard';

describe('CAI source boards → CimaBecco V1 feed', () => {
  it('unisce corso e annuncio senza confondere le date', () => {
    const feed = caiBoardToFeed({
      boardItems: [{
        id: 'news-1', title: 'Corso roccia', category: 'course_announcement',
        sourceUrl: 'https://cai.example.it/articoli/corso', publishedAt: '2026-11-25T10:00:00Z',
      }],
      courseListings: [{
        id: 'course-1', title: 'Corso roccia', sourceUrl: 'https://cai.example.it/articoli/corso',
        startsOn: '2026-12-15', datePrecision: 'day', registrationStatus: 'unverified',
      }],
    });
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({
      kind: 'course', publishedAt: '2026-11-25', startsAt: '2026-12-15',
    });
  });

  it('unisce URL con la stessa codifica percentuale, senza alterare link o date', () => {
    const rssUrl = 'https://organizzazione.cai.it/sez-reggio-calabria/2026/05/%f0%9d%98%beorso/';
    const officialUrl = 'https://organizzazione.cai.it/sez-reggio-calabria/2026/05/%F0%9D%98%BEorso/';
    const announcement = { id: 'news-rc', title: 'Annuncio corso', category: 'course_announcement' as const,
      sourceUrl: rssUrl, publishedAt: '2026-05-11T10:00:00Z' };
    const announcementsOnly = caiBoardToFeed({ boardItems: [announcement] });
    expect(announcementsOnly[0].startsAt).toBeUndefined();
    const feed = caiBoardToFeed({ boardItems: [announcement], courseListings: [
      { id: 'calendar-rc', title: 'Corso', sourceUrl: officialUrl,
        startsOn: '2026-06-05', datePrecision: 'day', registrationStatus: 'unverified' },
      { id: 'different-rc', title: 'Altro corso', sourceUrl: officialUrl + '?edition=2',
        startsOn: '2026-06-20', datePrecision: 'day', registrationStatus: 'unverified' },
    ] });
    expect(feed).toHaveLength(2);
    expect(feed.find(item => item.id === 'news-rc')).toMatchObject({
      sourceUrl: officialUrl, publishedAt: '2026-05-11', startsAt: '2026-06-05',
    });
  });

  it('non pubblica link impropri o notizie senza alcuna data verificata', () => {
    const feed = caiBoardToFeed({ boardItems: [
      {id:'x', title:'Senza fonte', category:'news', sourceUrl:'javascript:alert(1)', publishedOn:'2026-11-30'},
      {id:'y', title:'Senza data', category:'news', sourceUrl:'https://cai.example.it/novita', publishedOn:null},
    ] });
    expect(feed).toEqual([]);
  });

  it('non inventa alcuna data di pubblicazione per i corsi', () => {
    const feed = caiBoardToFeed({ courseListings: [{
      id: 'course-2', title:'Corso sentieri', sourceUrl:'https://cai.example.it/corsi/sentieri',
      startsOn: '2027-01-08', datePrecision:'day', registrationStatus:'unverified',
    }] });
    expect(feed).toHaveLength(1);
    expect(feed[0].publishedAt).toBeUndefined();
    expect(feed[0].startsAt).toBe('2027-01-08');
  });
});
