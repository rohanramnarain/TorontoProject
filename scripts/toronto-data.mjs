import { parse } from 'csv-parse/sync';
import pointInPolygon from 'point-in-polygon-hao';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { attribution, boundarySchema, licenceUrl, manifestSchema } from '../src/core/manifest.ts';
import { validatePlan } from '../src/core/validate-plan.ts';

const root = join(import.meta.dirname, '..');
const dataDirectory = join(root, 'public', 'data');
const manifestPath = join(dataDirectory, 'manifest.json');
const ckanOrigin = 'https://ckan0.cf.opendata.inter.prod-toronto.ca';
const packageSlug = 'parks-and-recreation-facilities';
const resourceId = '61691590-4c3f-42d3-94c5-443ad3856f64';
const boundarySlug = 'neighbourhoods';
const boundaryResourceId = '0719053b-28b7-48ea-b863-068823a93aaa';
const municipalitySlug = 'former-municipality-boundaries';
const municipalityResourceId = '4eadc3a3-bafa-44cf-a43f-f99a7fa98eb4';
const municipalities = new Map(['Scarborough', 'East York', 'Etobicoke', 'North York', 'York', 'Old Toronto']
  .map((name) => [name === 'Old Toronto' ? 'TORONTO' : name.toUpperCase(), name]));
const datasetId = 'toronto-parks';
const sourceHeaders = ['_id', 'LOCATIONID', 'ASSET_ID', 'ASSET_NAME', 'TYPE', 'AMENITIES', 'ADDRESS', 'PHONE', 'URL', 'geometry'];
const facilityTypes = new Set(['Park', 'Community Centre', 'Civic Centre']);
const columns = [
  { name: 'asset_id', label: 'Asset ID', type: 'string', description: 'Unique ASSET_ID in the City inventory.' },
  { name: 'asset_name', label: 'Facility name', type: 'string', description: 'Name supplied by the City.', aliases: ['park name', 'centre name'] },
  { name: 'facility_type', label: 'Facility type', type: 'string', description: 'Type supplied by the City.', groupable: true },
  { name: 'address', label: 'Address', type: 'string', nullable: true, description: 'Published facility address.' },
  { name: 'amenities', label: 'Listed amenities', type: 'string', nullable: true, isList: true, description: 'Selected amenities listed by the City, separated by comma and space.', aliases: ['features', 'equipment'] },
  { name: 'latitude', label: 'Latitude', type: 'number', description: 'WGS 84 latitude in decimal degrees.', units: '°' },
  { name: 'longitude', label: 'Longitude', type: 'number', description: 'WGS 84 longitude in decimal degrees.', units: '°' },
  { name: 'former_municipality', label: 'Former municipality', type: 'string', nullable: true, groupable: true,
    description: 'Former Toronto municipality containing the published facility point.', aliases: ['borough'] },
];

const measures = [{ id: 'record_count', operation: 'count', label: 'Facility records', description: 'Count the published facility asset records.' }];
const basePlan = {
  kind: 'query', datasetId, select: [], filters: [], groupBy: [], metrics: [],
  sort: [], limit: 20, visualization: 'table',
};
const recordCount = { measureId: 'record_count', alias: 'total' };

const examples = [
  {
    id: 'by-type',
    question: 'How many facilities are listed by type?',
    plan: { ...basePlan, groupBy: ['facility_type'], metrics: [recordCount], sort: [{ field: 'total', direction: 'desc' }] },
  },
  {
    id: 'park-count',
    question: 'How many parks are listed?',
    plan: { ...basePlan, metrics: [recordCount], filters: [{ field: 'facility_type', op: 'eq', value: 'Park' }] },
  },
  {
    id: 'off-leash-parks',
    question: 'Which parks list a dog off-leash area?',
    plan: {
      ...basePlan, select: ['asset_name', 'address'], sort: [{ field: 'asset_name', direction: 'asc' }],
      filters: [
        { field: 'facility_type', op: 'eq', value: 'Park' },
        { field: 'amenities', op: 'has_item', value: 'Dog Off-Leash Area' },
      ],
    },
  },
  {
    id: 'scarborough-parks', question: 'How many parks are in Scarborough?',
    plan: { ...basePlan, metrics: [recordCount], filters: [
      { field: 'facility_type', op: 'eq', value: 'Park' },
      { field: 'former_municipality', op: 'eq', value: 'Scarborough' },
    ] },
  },
  {
    id: 'either-court', question: 'How many parks list a tennis court or a pickleball court?',
    plan: { ...basePlan, metrics: [recordCount], filters: [
      { field: 'facility_type', op: 'eq', value: 'Park' },
      { field: 'amenities', op: 'has_any', value: ['Tennis Court', 'Pickleball Court'] },
    ] },
  },
];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function assetPath(id, checksum, extension = 'csv') {
  return `/data/${id}-${checksum.slice(0, 12)}.${extension}`;
}

async function fetchOfficial(url) {
  if (new URL(url).origin !== ckanOrigin) throw new Error('Unexpected CKAN source origin.');
  let response;
  try {
    response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    throw new Error(`Could not reach ${url} (${error.cause?.message ?? error.message}).`);
  }
  if (!response.ok) throw new Error(`Toronto CKAN returned HTTP ${response.status} for ${url}.`);
  return response;
}

async function readPackage(slug) {
  const response = await fetchOfficial(`${ckanOrigin}/api/3/action/package_show?id=${slug}`);
  const { success, result: pkg } = await response.json();
  if (!success || pkg?.name !== slug || pkg.license_id !== 'open-government-licence-toronto') {
    throw new Error(`The Toronto package ${slug} or its licence changed. Review the CKAN metadata.`);
  }
  return pkg;
}

async function downloadResource(resource, maxBytes) {
  if (!Number.isInteger(resource.size) || resource.size < 1 || resource.size > maxBytes) {
    throw new Error(`Unexpected source size ${resource.size} for ${resource.name}.`);
  }
  const file = await fetchOfficial(resource.url);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length !== resource.size) {
    throw new Error(`The download size (${bytes.length}) differs from CKAN metadata (${resource.size}).`);
  }
  return bytes;
}

async function readSource() {
  const pkg = await readPackage(packageSlug);
  const resource = pkg.resources.find((entry) => entry.id === resourceId);
  if (resource?.format !== 'CSV' || !resource.name.includes('4326') || !resource.last_modified) {
    throw new Error('The expected WGS 84 CSV resource could not be verified in CKAN.');
  }
  const datastore = pkg.resources.find((entry) => entry.id === resource.datastore_resource_id);
  const bytes = await downloadResource(resource, 10_000_000);
  const records = readCsv(bytes, sourceHeaders);
  if (records.length !== datastore?.record_count) {
    throw new Error(`The CSV has ${records.length} records and CKAN reports ${datastore?.record_count}.`);
  }
  return { pkg, resource, bytes, records, fetchedAt: new Date().toISOString() };
}

async function readBoundary() {
  const pkg = await readPackage(boundarySlug);
  const resource = pkg.resources.find(({ id }) => id === boundaryResourceId);
  if (resource?.format !== 'GeoJSON' || !resource.name.includes('4326') || !resource.last_modified) {
    throw new Error('The expected WGS 84 neighbourhood GeoJSON could not be verified in CKAN.');
  }
  const datastore = pkg.resources.find(({ id }) => id === resource.datastore_resource_id);
  const raw = JSON.parse(await downloadResource(resource, 5_000_000));
  if (raw.type !== 'FeatureCollection' || raw.crs?.properties?.name !== 'urn:ogc:def:crs:OGC:1.3:CRS84' ||
      !Array.isArray(raw.features) || raw.features.length !== datastore?.record_count) {
    throw new Error('Unexpected neighbourhood CRS or feature count.');
  }
  const features = raw.features.map(({ geometry, type }) => {
    if (type !== 'Feature' || geometry?.type !== 'MultiPolygon') throw new Error('Expected neighbourhood MultiPolygons.');
    const coordinates = geometry.coordinates.map((polygon) => polygon.map((ring) => ring.map((point) => {
      if (!pointInToronto(point)) throw new Error('A neighbourhood coordinate falls outside the expected Toronto envelope.');
      return point.map((value) => Number(value.toFixed(5)));
    })));
    return { type: 'Feature', properties: null, geometry: { type: 'MultiPolygon', coordinates } };
  });
  const bytes = Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }));
  const boundary = boundarySchema.parse({
    assetPath: assetPath('toronto-neighbourhoods', sha256(bytes), 'geojson'),
    sha256: sha256(bytes), bytes: bytes.length, featureCount: features.length,
    portalUrl: `https://open.toronto.ca/dataset/${pkg.name}/`,
    resourceUrl: resource.url, resourceId: resource.id, sourceUpdatedAt: resource.last_modified.slice(0, 10),
    fetchedAt: new Date().toISOString(), label: pkg.title,
  });
  verifyBoundary(boundary, bytes);
  return { boundary, boundaryBytes: bytes };
}

async function readMunicipalities() {
  const pkg = await readPackage(municipalitySlug);
  const resource = pkg.resources.find(({ id }) => id === municipalityResourceId);
  if (resource?.format !== 'GeoJSON' || !resource.name.includes('4326') || !resource.last_modified) {
    throw new Error('The former-municipality GeoJSON could not be verified.');
  }
  const bytes = await downloadResource(resource, 5_000_000);
  const raw = JSON.parse(bytes);
  if (raw.type !== 'FeatureCollection' || raw.crs?.properties?.name !== 'urn:ogc:def:crs:OGC:1.3:CRS84') {
    throw new Error('Unexpected former-municipality coordinate system.');
  }
  const areas = raw.features.map(({ properties, geometry }) => {
    const name = municipalities.get(properties.AREA_NAME);
    if (!name || geometry?.type !== 'MultiPolygon' || !geometry.coordinates.length ||
        !geometry.coordinates.every((polygon) => polygon.length && polygon.every((ring) =>
          ring.length >= 4 && ring.every(pointInToronto) && String(ring[0]) === String(ring.at(-1))))) {
      throw new Error('Unexpected former-municipality feature.');
    }
    return { name, polygons: geometry.coordinates };
  });
  if (areas.length !== municipalities.size || new Set(areas.map(({ name }) => name)).size !== municipalities.size) {
    throw new Error('Expected the six distinct former municipalities.');
  }
  return {
    areas, source: { portalUrl: `https://open.toronto.ca/dataset/${pkg.name}/`,
      resourceId: resource.id, resourceUrl: resource.url, sourceUpdatedAt: resource.last_modified.slice(0, 10), sha256: sha256(bytes) },
  };
}

function municipalityFor(point, areas) {
  const matches = areas.filter(({ polygons }) => polygons.some((polygon) => pointInPolygon(point, polygon) === true));
  return matches.length === 1 ? matches[0].name : null;
}

function pointInToronto(point) {
  if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) return false;
  const [lon, lat] = point;
  return lat > 43 && lat < 44.5 && lon > -80 && lon < -78;
}

function verifyBoundary(boundary, bytes) {
  const checksum = sha256(bytes);
  if (bytes.length !== boundary.bytes || checksum !== boundary.sha256 ||
      boundary.assetPath !== assetPath('toronto-neighbourhoods', checksum, 'geojson')) {
    throw new Error('The neighbourhood layer does not match its path, size or SHA-256.');
  }
  const { type, features } = JSON.parse(bytes);
  if (type !== 'FeatureCollection' || features.length !== boundary.featureCount) throw new Error('Neighbourhood feature count mismatch.');
  for (const { geometry } of features) {
    if (geometry.type !== 'MultiPolygon' || !geometry.coordinates.length) throw new Error('Missing neighbourhood geometry.');
    for (const polygon of geometry.coordinates) {
      if (!polygon.length) throw new Error('Missing neighbourhood polygon.');
      for (const ring of polygon) {
        if (!ring.every(pointInToronto) || new Set(ring.map(String)).size < 3 ||
            String(ring[0]) !== String(ring.at(-1))) throw new Error('Invalid neighbourhood polygon ring.');
      }
    }
  }
}

function readCsv(bytes, expectedHeaders) {
  const [headers, ...rows] = parse(bytes, { bom: true, skip_empty_lines: true });
  if (JSON.stringify(headers) !== JSON.stringify(expectedHeaders)) {
    throw new Error(`Unexpected CSV columns. Expected ${expectedHeaders.join(', ')}. Observed ${headers?.join(', ')}.`);
  }
  return rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index]])));
}

function normalize({ ASSET_ID, ASSET_NAME, TYPE, ADDRESS, AMENITIES, geometry }) {
  const { type, coordinates } = JSON.parse(geometry);
  if (type !== 'MultiPoint' || coordinates?.length !== 1 || coordinates[0]?.length !== 2) {
    throw new Error(`Asset ${ASSET_ID} has an unexpected geometry.`);
  }
  const [longitude, latitude] = coordinates[0];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error(`Asset ${ASSET_ID} has a non-numeric coordinate.`);
  }
  const amenities = AMENITIES.trim();
  return {
    asset_id: ASSET_ID.trim(),
    asset_name: ASSET_NAME.trim(),
    facility_type: TYPE.trim(),
    address: ADDRESS.trim() || null,
    amenities: amenities === 'None' || amenities === '' ? null : amenities.split(',').map((item) => item.trim()).join(', '),
    latitude,
    longitude,
  };
}

function validateRows(rows) {
  if (rows.length === 0) throw new Error('The dataset has no records.');
  const ids = new Set();
  for (const row of rows) {
    if (!/^\d+$/.test(row.asset_id) || ids.has(row.asset_id)) {
      throw new Error(`Missing, malformed or duplicate asset ID ${row.asset_id}.`);
    }
    ids.add(row.asset_id);
    if (!row.asset_name.trim() || !facilityTypes.has(row.facility_type)) {
      throw new Error(`Asset ${row.asset_id} has an invalid name or an unrecognized type.`);
    }
    // This broad envelope catches a changed CRS and reversed longitude and latitude.
    const [lat, lon] = [Number(row.latitude), Number(row.longitude)];
    if (!pointInToronto([lon, lat])) {
      throw new Error(`Asset ${row.asset_id} falls outside the expected Toronto coordinate envelope.`);
    }
    if (row.amenities && (row.amenities === 'None' || row.amenities.split(', ').some((item) => !item.trim()))) {
      throw new Error(`Asset ${row.asset_id} has malformed normalized amenities.`);
    }
  }
}

function csvCell(value) {
  if (value === null) return '';
  return `"${String(value).replaceAll('"', '""')}"`;
}

function verifySnapshot(manifest, bytes) {
  const snapshot = manifest.snapshot;
  if (bytes.length !== snapshot.bytes || sha256(bytes) !== snapshot.sha256 ||
      snapshot.assetPath !== assetPath(manifest.id, snapshot.sha256)) {
    throw new Error('The built CSV does not match its versioned path, size or SHA-256 in the manifest.');
  }
  const rows = readCsv(bytes, manifest.columns.map(({ name }) => name));
  validateRows(rows);
  const geography = manifest.geo?.formerMunicipalities;
  if (geography && (rows.filter((row) => !row.former_municipality).length !== geography.unmatchedCount ||
      rows.some((row) => row.former_municipality && ![...municipalities.values()].includes(row.former_municipality)))) {
    throw new Error('Former-municipality assignments disagree with the manifest.');
  }
  if (rows.length !== snapshot.rowCount || rows.length !== snapshot.sourceRowCount) {
    throw new Error('The CSV row count does not match its manifest and source row count.');
  }
  for (const { plan } of manifest.examples) validatePlan(manifest, plan);
  return rows;
}

async function refresh() {
  const [{ pkg, resource, records, bytes: raw, fetchedAt }, { boundary, boundaryBytes }, geography] = await Promise.all([
    readSource(), readBoundary(), readMunicipalities(),
  ]);
  const rows = records.map(normalize).map((row) => ({
    ...row, former_municipality: municipalityFor([row.longitude, row.latitude], geography.areas),
  }));
  const unmatchedCount = rows.filter((row) => !row.former_municipality).length;
  const headers = columns.map(({ name }) => name);
  const lines = rows.map((row) => headers.map((name) => csvCell(row[name])).join(','));
  const bytes = Buffer.from([headers.join(','), ...lines, ''].join('\n'));
  const checksum = sha256(bytes);
  const manifest = manifestSchema.parse({
    id: datasetId,
    title: pkg.title,
    description: 'Toronto’s published inventory of parks, community centres, civic centres and selected amenities.',
    jurisdiction: 'Toronto',
    tags: ['parks', 'recreation', 'community centres', 'amenities'],
    recordLabel: 'facility records',
    source: {
      portalUrl: `https://open.toronto.ca/dataset/${pkg.name}/`,
      packageId: pkg.id,
      resourceId: resource.id,
      resourceUrl: resource.url,
      licenceUrl,
      attribution,
    },
    snapshot: {
      assetPath: assetPath(datasetId, checksum), format: 'csv', sha256: checksum,
      sourceSha256: sha256(raw), sourceBytes: raw.length, fetchedAt,
      sourceUpdatedAt: resource.last_modified.slice(0, 10),
      rowCount: rows.length, sourceRowCount: records.length, bytes: bytes.length,
      grain: 'One published facility asset record per unique ASSET_ID.',
      transformations: [
        'Kept every resource record. Selected ASSET_ID, ASSET_NAME, TYPE, ADDRESS, AMENITIES and geometry.',
        'Renamed columns, trimmed surrounding whitespace and represented blank addresses and absent amenity lists as null.',
        'Normalized the comma-separated amenity lists. Extracted latitude and longitude from each WGS 84 MultiPoint with one coordinate pair.',
        'Assigned each facility point strictly inside one official former-municipality polygon to that area. TORONTO in the historical layer is displayed as Old Toronto.',
      ],
    },
    primaryKey: 'asset_id',
    columns: columns.map((column) => {
      if (column.name === 'facility_type') return { ...column, values: [...new Set(rows.map((row) => row.facility_type))].sort() };
      if (column.name === 'former_municipality') return { ...column, values: [...municipalities.values()].sort() };
      if (column.isList) return { ...column, values: [...new Set(rows.flatMap((row) => row.amenities?.split(', ') ?? []))].sort() };
      return column;
    }),
    defaultColumns: ['asset_name', 'facility_type', 'address'],
    measures,
    geo: { latColumn: 'latitude', lonColumn: 'longitude', labelColumn: 'asset_name', boundary,
      formerMunicipalities: { ...geography.source, unmatchedCount } },
    examples,
    limitations: [
      'This citywide inventory is a snapshot. Check the City’s site for current hours and operating status.',
      'Amenities come from the City’s selected list. A blank amenity field gives no information about amenities at that facility.',
      'Counts describe facility asset records. Multiple assets can share a site or address.',
      `Former municipalities use the City’s historical boundaries and each facility’s published point. Unassigned records (${unmatchedCount}) count toward citywide totals only when no municipality is selected.`,
    ],
  });
  verifySnapshot(manifest, bytes);

  await mkdir(dataDirectory, { recursive: true });
  const stage = await mkdtemp(join(root, '.data-refresh-'));
  try {
    const stagedCsv = join(stage, 'snapshot.csv');
    const stagedBoundary = join(stage, 'boundary.geojson');
    const stagedManifest = join(stage, 'manifest.json');
    await writeFile(stagedCsv, bytes);
    await writeFile(stagedBoundary, boundaryBytes);
    await writeFile(stagedManifest, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(stagedCsv, join(dataDirectory, basename(manifest.snapshot.assetPath)));
    await rename(stagedBoundary, join(dataDirectory, basename(boundary.assetPath)));
    await rename(stagedManifest, manifestPath);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  console.log(`Published ${rows.length} official facility records in ${manifest.snapshot.assetPath} (${bytes.length} bytes).`);
  console.log(`Published ${boundary.featureCount} official neighbourhood boundaries in ${boundary.assetPath} (${boundary.bytes} bytes).`);
}

async function verify() {
  const raw = await readFile(manifestPath, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') throw new Error('Missing data manifest. Restore the tracked snapshot or run npm run data:refresh.');
    throw error;
  });
  const manifest = manifestSchema.parse(JSON.parse(raw));
  const bytes = await readFile(join(dataDirectory, basename(manifest.snapshot.assetPath)));
  const rows = verifySnapshot(manifest, bytes);
  const boundary = manifest.geo?.boundary;
  if (!boundary) throw new Error('The Toronto neighbourhood map layer is missing from the manifest.');
  verifyBoundary(boundary, await readFile(join(dataDirectory, basename(boundary.assetPath))));
  console.log(`Verified ${rows.length} records, ${bytes.length} bytes and SHA-256 ${manifest.snapshot.sha256}.`);
  console.log(`Verified ${boundary.featureCount} neighbourhoods, ${boundary.bytes} bytes and SHA-256 ${boundary.sha256}.`);
}

async function inspect() {
  const { pkg, resource, bytes, records } = await readSource();
  console.log(`Toronto CKAN package ${pkg.name} (${pkg.id})\nMetadata modified ${pkg.metadata_modified}`);
  console.table(pkg.resources.map(({ id, name, format, last_modified, datastore_active, url }) => (
    { id, name, format, modified: last_modified, datastore: datastore_active, url }
  )));
  console.log(`Selected ${resource.name}. CSV contains ${records.length} records and ${bytes.length} bytes.`);
  console.log(`Fields ${sourceHeaders.join(', ')}`);
  console.table(records.slice(0, 3).map(({ ASSET_ID, ASSET_NAME, TYPE, AMENITIES }) => ({ ASSET_ID, ASSET_NAME, TYPE, AMENITIES })));
  const { boundary } = await readBoundary();
  console.log(`Map source ${boundary.label}, ${boundary.featureCount} verified features, ${boundary.resourceUrl}`);
}

try {
  const action = { inspect, refresh, verify }[process.argv[2]];
  if (!['inspect', 'refresh', 'verify'].includes(process.argv[2])) throw new Error('Choose inspect, refresh or verify.');
  await action();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
