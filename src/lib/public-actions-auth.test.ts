import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sendWhatsAppText,
  sendWhatsAppTemplate,
  listWhatsAppTemplates,
  deleteWhatsAppTemplate,
  createPlatformWhatsAppTemplate,
} from '@/app/actions/whatsapp-actions';
import { fetchStockHistory } from '@/app/actions/product-actions';

// Server actions are public HTTP endpoints: none of these may run without a verified caller.
test('WhatsApp server actions reject callers without an ID token', async () => {
  const results = await Promise.all([
    sendWhatsAppText('', 'biz_victim', { phoneId: 'p1' }, '919999999999', 'hi'),
    sendWhatsAppTemplate('', 'biz_victim', { phoneId: 'p1' }, '919999999999', 'hello_world'),
    sendWhatsAppTemplate('', { phoneId: 'p1', accessToken: 'x' }, '919999999999', 'hello_world'),
    listWhatsAppTemplates('', 'biz_victim', { wabaId: 'w1' }),
    deleteWhatsAppTemplate('', 'biz_victim', { wabaId: 'w1' }, 'tpl'),
    createPlatformWhatsAppTemplate('', { wabaId: 'w1', accessToken: 'x' }, { name: 'a', category: 'UTILITY', language: 'en', components: [] }),
  ]);
  for (const res of results) {
    assert.equal(res.success, false);
    assert.equal(res.error, 'UNAUTHORIZED');
  }
});

test('fetchStockHistory rejects callers without an ID token', async () => {
  const res = await fetchStockHistory({ businessId: 'biz_victim' });
  assert.equal(res.success, false);
  assert.equal(res.error, 'UNAUTHORIZED');
});
