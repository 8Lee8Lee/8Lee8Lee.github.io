import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {cssVariables} from '../assets/theme-core.js';
const root=new URL('../',import.meta.url);
const config=JSON.parse(fs.readFileSync(new URL('data/site-config.json',root),'utf8'));
const css='/* Generated from data/site-config.json. Edit settings in config.html. */\n:root{\n'+Object.entries(cssVariables(config)).map(([key,value])=>`  ${key}: ${value};`).join('\n')+'\n}\n';
const target=process.argv[2] || fileURLToPath(new URL('assets/design-tokens.css',root));
fs.writeFileSync(target,css);
