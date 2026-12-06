export const datasetId = 'toronto-parks';

const park = { field: 'facility_type', op: 'eq', value: 'Park' };
const centre = { field: 'facility_type', op: 'eq', value: 'Community Centre' };
const area = (value) => ({ field: 'former_municipality', op: 'eq', value });
const item = (value) => ({ field: 'amenities', op: 'has_item', value });
const eitherCourt = { field: 'amenities', op: 'has_any', value: ['Tennis Court', 'Pickleball Court'] };

const base = {
  kind: 'query', datasetId, select: [], filters: [], groupBy: [], metrics: [],
  sort: [], limit: 20, visualization: 'table',
};

function count(...filters) {
  return { ...base, filters, metrics: [{ measureId: 'record_count', alias: 'total' }] };
}

function by(field, ...filters) {
  return { ...count(...filters), groupBy: [field], sort: [{ field: 'total', direction: 'desc' }] };
}

function compare(first, second, ...filters) {
  return { ...by('former_municipality', ...filters), compareValues: [first, second], limit: 2 };
}

function alphabetical(limit, ...filters) {
  return { ...base, filters, select: ['asset_name', 'address'], sort: [{ field: 'asset_name', direction: 'asc' }], limit };
}

export const examples = [
  { id: 'by-type', question: 'How many facilities are listed by type?', plan: by('facility_type') },
  { id: 'park-count', question: 'How many parks are listed?', plan: count(park) },
  { id: 'off-leash-parks', question: 'Which parks list a dog off-leash area?', plan: alphabetical(20, park, item('Dog Off-Leash Area')) },
  { id: 'scarborough-parks', question: 'How many parks are in Scarborough?', plan: count(park, area('Scarborough')) },
  { id: 'either-court', question: 'How many parks list a tennis court or a pickleball court?', plan: count(park, eitherCourt) },
  { id: 'both-courts', question: 'How many parks list both tennis and pickleball courts?', plan: count(park, item('Tennis Court'), item('Pickleball Court')) },
  { id: 'scarborough-courts', question: 'How many Scarborough parks list tennis or pickleball courts?', plan: count(park, area('Scarborough'), eitherCourt) },
  { id: 'north-york-playgrounds', question: 'How many North York parks list a playground?', plan: count(park, area('North York'), item('Playground')) },
  { id: 'etobicoke-dogs', question: 'List the first five Etobicoke parks with a dog off-leash area alphabetically.', plan: alphabetical(5, park, area('Etobicoke'), item('Dog Off-Leash Area')) },
  { id: 'east-york-washrooms', question: 'How many East York parks list a washroom?', plan: count(park, area('East York'), item('Washroom')) },
  { id: 'york-basketball', question: 'How many parks in York list a basketball court?', plan: count(park, area('York'), item('Basketball Court')) },
  { id: 'old-toronto-ping-pong', question: 'List the first five Old Toronto parks with outdoor ping pong alphabetically.', plan: alphabetical(5, park, area('Old Toronto'), item('Outdoor Ping Pong/Table Tennis')) },
  { id: 'centre-washrooms', question: 'How many community centres list a washroom?', plan: count(centre, item('Washroom')) },
  { id: 'parks-by-area', question: 'How many parks are listed by former municipality?', plan: by('former_municipality', park) },
  { id: 'playgrounds-washrooms', question: 'How many parks list both a playground and a washroom?', plan: count(park, item('Playground'), item('Washroom')) },
  { id: 'blank-amenities', question: 'How many facilities have a blank amenity list?', plan: count({ field: 'amenities', op: 'is_null' }) },
  { id: 'compare-playgrounds', question: 'Which has more parks with playgrounds, Scarborough or North York?', plan: compare('Scarborough', 'North York', park, item('Playground')) },
  { id: 'compare-courts', question: 'Compare parks with tennis or pickleball courts in East York and York.', plan: compare('East York', 'York', park, eitherCourt) },
  { id: 'compare-beaches', question: 'Compare parks with beaches in Old Toronto and North York.', plan: compare('Old Toronto', 'North York', park, item('Beach')) },
];
