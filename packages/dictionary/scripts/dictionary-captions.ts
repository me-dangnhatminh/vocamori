// Offline benchmark inputs only. No learner transcripts or browser traffic.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const source = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a010000/a010100/a010116/10116_';
const tracks = [
  ['ASU_BH_Orbit', '0fb8a0f7b9d233ae65b4186b01fbb2165c10cf5c1956b8a23fc3906aab961716'],
  ['ASU_Clay_Fusion', 'd44e188bac88d47e7c7ebee1ecf807f9bdd9d0f1858782ed7980f730fa99131b'],
  ['ASU_Infrared_Detection_Circuit', '9590f1d1a473a99a2d4ece68a583b4c3fe7ead88a15d99d6f7d9c34e3eae2ac1'],
  ['ASU_Large_Star', '94aa6e8aa6df3b42c5958082d17b7c257fbec9af0dc131dc9f726654cddf9459'],
  ['ASU_Sources_and_Detectors', 'f55c5339d8b304525aedd445624884a2e825cea06063897e8e9546747d8b64c5'],
  ['ASU_Supernova_Ball_Bounce', 'b4a5b7e8af840eb57afc2512883539061eb1a63d551559c60c4661115bf24e32'],
  ['ASU_Supernova_Can_Crunch', 'd6ccec0b958b1b98edd56a05e6d0315199190b7b18a52823b8af0ccb14a41ba2'],
  ['Small_Star_Life_Cycle', '5bc6e50393b108fbee50a8e1200c8ee71395686f9f4d8ec06fc9e72944af6cfd'],
  ['Spectroscope_Assembly', 'f7d047ddb646a2c7d2bcae8ab57a5a889fdbc0d128949a172743e6ef5d3ba4c5'],
  ['Telescope_Assembly', '2f7bafa959cddec8b7368ca5c09a0886dd0fb9d8dfbd3750ca9851431fd26ca8'],
] as const;
export const captionSample = {
  id: 'nasa-au-en-1',
  source: 'https://science.nasa.gov/svs/afterschool-universe/',
  attribution: 'NASA/Goddard, Afterschool Universe. English captions, educational evaluation only.',
  sha256: '131645406e443937f22892db6203eaad6e1834c135e84411aee536daedd96f4f',
  tokens: 3693,
};
const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

// This tokenizer is specific to the pinned NASA VTT layout.
export function captionRows(vtt: string) {
  const rows: string[] = [];
  for (const raw of vtt.normalize('NFC').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^\d+$/.test(line) || line.includes('-->') || line.startsWith('WEBVTT') || line === 'Music') continue;
    for (const token of line
      .replace(/^Narrator: */, '')
      .toLowerCase()
      .match(/[a-z]+(?:['’-][a-z]+)*/g) ?? [])
      rows.push('en\t' + token + '\n');
  }
  return rows.join('');
}
async function prepareCaptions(destination: string) {
  let data = '';
  for (const [name, sha] of tracks) {
    const response = await fetch(source + name + '_SRT_Captions-en_US.vtt', {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error('NASA caption download failed: ' + response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (hash(bytes) !== sha) throw Error('NASA caption version changed: ' + name);
    data += captionRows(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  if (hash(data) !== captionSample.sha256) throw Error('Unexpected caption sample');
  writeFileSync(destination, data, { flag: 'wx', mode: 0o600 });
  console.log(captionSample.id, captionSample.tokens, captionSample.sha256);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw Error('Expected a new local TSV path');
  await prepareCaptions(process.argv[2]);
}
