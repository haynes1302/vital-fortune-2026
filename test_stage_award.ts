import { adminFetch } from './src/utils/adminFetch';

async function test() {
  const response = await adminFetch('/api/admin/record-stage-winner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rank: 3,
      stageAwardedToCode: 'INVALID-UAT-CODE'
    })
  });

  const result = await response.json();

  console.log('HTTP:', response.status);
  console.log('Result:', result);
}

test().catch(console.error);
