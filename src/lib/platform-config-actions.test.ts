import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listPlatformGatewaysAction,
  savePlatformGatewayAction,
  deletePlatformGatewayAction,
  getPlatformMetaConfigAction,
  savePlatformMetaConfigAction,
} from '@/app/actions/platform-config-actions';
import { getGlobalRetentionPolicyAction } from '@/app/actions/cleanup-actions';
import { listGatewayMetadata } from '@/app/actions/p0-migration';

test('owner config actions refuse callers without an ID token', async () => {
  for (const res of await Promise.all([
    listPlatformGatewaysAction(''),
    savePlatformGatewayAction('', { id: 'razorpay', name: 'Razorpay', apiSecret: 'x' }),
    deletePlatformGatewayAction('', 'razorpay'),
    getPlatformMetaConfigAction(''),
    savePlatformMetaConfigAction('', { accessToken: 'x' }),
    getGlobalRetentionPolicyAction(''),
  ])) {
    assert.equal(res.success, false);
    assert.match(String((res as any).error), /UNAUTHORIZED/);
  }
});

test('tenant gateway metadata needs a merchant token', async () => {
  await assert.rejects(listGatewayMetadata('', 'biz_victim'));
});
