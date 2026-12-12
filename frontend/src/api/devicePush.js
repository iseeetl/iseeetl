import apiClient from '@/api/apiClient';

export const enablePush = (deliveryId) =>
  apiClient.post('/api/user/push/enable', { onesignal_delivery_id: deliveryId });
