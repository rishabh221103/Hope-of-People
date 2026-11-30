import { request } from './api';
import { AssistanceRequestItem } from './assistanceService';
import { UserProfile } from './userService';

export interface AdminMetrics {
  totalUsers: number;
  totalRequests: number;
  pendingRequests: number;
  approvedRequests: number;
  rejectedRequests: number;
  fulfilledRequests: number;
  totalTargetAmount: number;
  totalRaisedAmount: number;
}

export interface ReviewRequestPayload {
  action: 'APPROVE' | 'REJECT';
  remarks?: string;
}

export const adminService = {
  getAllUsers: async (page = 0, size = 50): Promise<UserProfile[]> => {
    const res = await request<any>(`/admin/users?page=${page}&size=${size}`);
    return Array.isArray(res) ? res : (res?.content || []);
  },

  updateUserStatus: (userId: number, status: 'ACTIVE' | 'SUSPENDED' | 'PENDING') =>
    request<UserProfile>(`/admin/users/${userId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),

  getReviewQueue: async (status?: string): Promise<AssistanceRequestItem[]> => {
    const query = status ? `?status=${status}` : '';
    const res = await request<any>(`/admin/assistance${query}`);
    return Array.isArray(res) ? res : (res?.content || []);
  },

  reviewRequest: (requestId: number, payload: ReviewRequestPayload) =>
    request<AssistanceRequestItem>(`/admin/assistance/${requestId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getMetrics: () => request<AdminMetrics>('/admin/metrics'),
};
