import test from 'node:test';
import assert from 'node:assert/strict';
import {composeMail, CONTACT_EMAIL} from '../assets/contact-core.js';

const base = {role: '브랜드', company: '굿 & 코', name: '김담당', phone: '', email: 'a@b.co', topics: ['아마존', 'Meta 광고'], message: '첫 줄\n둘째 줄 100% ?&='};

test('문의 내용을 그대로 되돌릴 수 있는 메일 링크를 만든다', () => {
  const {href, text, subject} = composeMail(base);
  assert.ok(href.startsWith(`mailto:${CONTACT_EMAIL}?subject=`));
  const query = new URLSearchParams(href.split('?').slice(1).join('?').replace(/\+/g, '%2B'));
  assert.deepEqual([...query.keys()], ['subject', 'body']);
  assert.equal(query.get('subject'), subject);
  assert.equal(query.get('body').replace(/\r\n/g, '\n'), text);
  assert.match(text, /관심 서비스: 아마존, Meta 광고/);
  assert.doesNotMatch(text, /연락처/);
});

test('제목에 줄바꿈이 들어가지 않는다', () => {
  assert.equal(composeMail({...base, company: 'A\r\nBcc: x@y.z'}).subject, '[정글메이커 문의] A Bcc: x@y.z');
});
