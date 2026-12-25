// O banco do PC é de um programa por vez: o segundo é recusado antes de encostar na pasta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { abrirBanco } from '../src/banco.js';

