#!/usr/bin/env node
/**
 * Docusaurus 문서 품질·규칙 자동 검증 스크립트
 * - kebab-case 파일명 검사
 * - 필수 frontmatter(title, description, sidebar_position) 및 폴더 내 sidebar_position 중복 검사
 * - 자격 증명·비밀키 유출 패턴 검사
 */
import fs from 'node:fs';
import path from 'node:path';

const DOCS_DIR = path.resolve('docs');
const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.mdx?$/;
const SECRET_PATTERNS = [
  {name: 'GitHub Token', regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/},
  {name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/},
  {name: 'Hardcoded Password', regex: /^\s*password\s*=\s*"(?!\s*"|<[^>]+>|\.\.\.)[^"]{3,}"/m},
];

const errors = [];
let checkedFiles = 0;

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (kv) data[kv[1]] = kv[2].trim();
  }
  return data;
}

function walk(dir) {
  const entries = fs.readdirSync(dir, {withFileTypes: true});
  const positions = new Map();

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(DOCS_DIR, full).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      const catFile = path.join(full, '_category_.json');
      if (fs.existsSync(catFile)) {
        try {
          const cat = JSON.parse(fs.readFileSync(catFile, 'utf8'));
          if (typeof cat.position === 'number') {
            if (positions.has(cat.position)) {
              errors.push(`[position 중복] ${rel}/_category_.json (${cat.position}) ↔ ${positions.get(cat.position)}`);
            } else {
              positions.set(cat.position, `${rel}/_category_.json`);
            }
          }
        } catch (err) {
          errors.push(`[JSON 오류] ${rel}/_category_.json: ${err.message}`);
        }
      }
      walk(full);
      continue;
    }

    if (!entry.name.endsWith('.md') && !entry.name.endsWith('.mdx')) continue;
    checkedFiles++;

    if (!KEBAB_RE.test(entry.name)) {
      errors.push(`[파일명 규칙] kebab-case 가 아닙니다: ${rel}`);
    }

    const content = fs.readFileSync(full, 'utf8');
    const fm = parseFrontmatter(content);
    if (!fm) {
      errors.push(`[frontmatter 누락] ${rel}`);
    } else {
      for (const field of ['title', 'description', 'sidebar_position']) {
        if (!fm[field]) errors.push(`[frontmatter 필수 항목 누락] ${rel}: '${field}'`);
      }
      const pos = Number(fm.sidebar_position);
      if (Number.isFinite(pos)) {
        if (positions.has(pos)) {
          errors.push(`[position 중복] ${rel} (${pos}) ↔ ${positions.get(pos)}`);
        } else {
          positions.set(pos, rel);
        }
      }
    }

    for (const {name, regex} of SECRET_PATTERNS) {
      if (regex.test(content)) {
        errors.push(`[민감 정보 의심: ${name}] ${rel}`);
      }
    }
  }
}

walk(DOCS_DIR);

if (errors.length > 0) {
  console.error(`문서 검증 실패 (${errors.length}건):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`문서 검증 통과: ${checkedFiles}개 파일 검사 완료.`);
