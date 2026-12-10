import fs from 'node:fs';
import {buildCatalog} from '../assets/catalog.js';
const source = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(buildCatalog(source), null, 2) + '\n');
