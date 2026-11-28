/**
 * Türkiye'de bilinen kahve zincirleri (OSM içe aktarması, scripts/import-osm-places.mjs).
 * Eşleştirme: OSM brand:wikidata ya da brand/name/name:tr metni (Türkçe harf ve büyük/küçük farkı yok sayılır).
 */
export const CAFE_CHAINS = [
  { name: 'Starbucks', re: /\bstarbucks\b/, wikidata: 'Q37158' },
  { name: 'Mado', re: /\bmado\b/, wikidata: 'Q17116336' },
  { name: 'Kahve Dünyası', re: /\bkahve dunyasi\b/, wikidata: 'Q28008050' },
  { name: 'Espressolab', re: /\bespresso ?lab\b/, wikidata: 'Q97599059' },
  { name: "Gloria Jean's", re: /\bgloria jean/, wikidata: 'Q2666365' },
  { name: 'Arabica', re: /\barabica\b/, wikidata: 'Q115987749' },
  { name: 'Caffè Nero', re: /\bcaff?e nero\b/, wikidata: 'Q675808' },
  { name: 'Simit Sarayı', re: /\bsimit sarayi\b/, wikidata: 'Q28042608' },
  { name: 'Özsüt', re: /\bozsut\b/, wikidata: 'Q20472928' },
  { name: 'Coffy', re: /\bcoffy\b/ },
  { name: 'Kahve Diyarı', re: /\bkahve diyari\b/ },
  { name: 'Coffee Lab', re: /\bcoffee ?lab\b/, wikidata: 'Q109568497' },
  { name: 'Brew Mood', re: /\bbrew ?mood\b/ },
  { name: 'Caribou Coffee', re: /\bcaribou\b/, wikidata: 'Q5039494' },
  { name: 'Kronotrop', re: /\bkronotrop\b/ },
  { name: 'Tchibo', re: /\btchibo\b/, wikidata: 'Q564213' },
  { name: 'Costa Coffee', re: /\bcosta coffee\b/, wikidata: 'Q608845' },
  { name: 'Petra Roasting Co.', re: /\bpetra roasting\b/ },
  { name: "Walter's Coffee Roastery", re: /\bwalter ?s coffee\b/ },
];

/** "Kahve DÜNYASI'nın" → "kahve dunyasi nin" (karşılaştırma metni) */
const norm = (s) =>
  String(s ?? '')
    .replace(/[İIı]/g, 'i')
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** OSM etiketleri → zincirin görünen adı ya da null */
export function chainOf(tags) {
  const byId = tags['brand:wikidata'] && CAFE_CHAINS.find((c) => c.wikidata === tags['brand:wikidata']);
  if (byId) return byId.name;
  const text = norm([tags.brand, tags.name, tags['name:tr']].filter(Boolean).join(' '));
  return CAFE_CHAINS.find((c) => c.re.test(text))?.name ?? null;
}

/**
 * Yakın iki kayıt aynı mekan sayılabilir mi (kopya kuralı): aynı tür; kafede ayrıca aynı zincir
 * (AVM'lerde/havalimanlarında farklı zincirler yan yana durur). { category, name, chain? } alır; chain verilmezse addan.
 */
export function sameKind(a, b) {
  if (a.category !== b.category) return false;
  if (a.category !== 'kafe') return true;
  const ca = a.chain ?? chainOf({ name: a.name });
  return ca !== null && ca === (b.chain ?? chainOf({ name: b.name }));
}

/** İzmir başlangıç listesine eklenen zincirler (kullanıcı onayı); scripts/import-izmir-chains.mjs */
export const IZMIR_CHAINS = [
  { name: 'Starbucks', category: 'kafe', re: /\bstarbucks\b/, wikidata: 'Q37158' },
  { name: 'Kahve Dünyası', category: 'kafe', re: /\bkahve dunyasi\b/, wikidata: 'Q28008050' },
  { name: "McDonald's", category: 'restoran', re: /\bmc ?donald/, wikidata: 'Q38076' },
  { name: 'Burger King', category: 'restoran', re: /\bburger king\b/, wikidata: 'Q177054' },
  { name: 'KFC', category: 'restoran', re: /\bkfc\b|\bkentucky fried\b/, wikidata: 'Q524757' },
  { name: 'Popeyes', category: 'restoran', re: /\bpopeyes\b/, wikidata: 'Q1330910' },
  { name: 'Köfteci Yusuf', category: 'restoran', re: /\bkofteci yusuf\b/ },
];

/** OSM etiketleri / mekan adı → { name, category } ya da null */
export function izmirChainOf(tags) {
  const byId = tags['brand:wikidata'] && IZMIR_CHAINS.find((c) => c.wikidata === tags['brand:wikidata']);
  const text = norm([tags.brand, tags.name, tags['name:tr']].filter(Boolean).join(' '));
  const c = byId || IZMIR_CHAINS.find((x) => x.re.test(text));
  return c ? { name: c.name, category: c.category } : null;
}
