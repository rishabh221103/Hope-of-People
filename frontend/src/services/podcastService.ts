import { request, resolveApiUrl } from './api';

const normalizePodcast = (item: PodcastItem): PodcastItem => ({
  ...item,
  audioUrl: resolveApiUrl(item.audioUrl),
  coverImageUrl: item.coverImageUrl ? resolveApiUrl(item.coverImageUrl) : item.coverImageUrl,
});

export interface PodcastItem {
  id: number;
  userId: number;
  creatorName: string;
  creatorEmail: string;
  creatorRole: string;

  title: string;
  description: string;
  audioUrl: string;
  coverImageUrl?: string;
  hostName: string;
  guestName?: string;
  category: string;
  durationSeconds: number;
  playsCount: number;
  likesCount: number;
  isLikedByCurrentUser?: boolean;
  publishedAt: string;
  createdAt: string;

  // Linked Assistance Request
  assistanceRequestId?: number;
  assistanceRequestTitle?: string;
  assistanceCategory?: string;
  assistanceTargetAmount?: string;
  assistanceRaisedAmount?: string;

  // Linked Business Campaign
  businessCampaignId?: number;
  businessName?: string;
  businessTargetAmount?: string;
  businessRaisedAmount?: string;
}

export interface CreatePodcastPayload {
  title: string;
  description: string;
  audioUrl: string;
  coverImageUrl?: string;
  hostName: string;
  guestName?: string;
  category: string;
  durationSeconds?: number;
  assistanceRequestId?: number;
  businessCampaignId?: number;
}

export const podcastService = {
  getPodcasts: async (params?: { category?: string; search?: string; sort?: string }): Promise<PodcastItem[]> => {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);
    if (params?.search) query.append('search', params.search);
    if (params?.sort) query.append('sort', params.sort);

    const qs = query.toString() ? `?${query.toString()}` : '';
    const res = await request<any>(`/podcasts${qs}`, {
      method: 'GET',
    });
    const list = Array.isArray(res) ? res : (res?.content || []);
    return list.map(normalizePodcast);
  },

  getPodcastById: async (id: number): Promise<PodcastItem> => {
    const item = await request<PodcastItem>(`/podcasts/${id}`, {
      method: 'GET',
    });
    return normalizePodcast(item);
  },

  createPodcast: async (payload: CreatePodcastPayload): Promise<PodcastItem> => {
    const item = await request<PodcastItem>('/podcasts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizePodcast(item);
  },

  uploadAudio: async (file: File): Promise<{ filename: string; audioUrl: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    const uploaded = await request<{ filename: string; audioUrl: string }>('/podcasts/upload', {
      method: 'POST',
      body: formData,
    });
    return {
      ...uploaded,
      audioUrl: resolveApiUrl(uploaded.audioUrl),
    };
  },

  recordPlay: async (id: number): Promise<void> => {
    return request<void>(`/podcasts/${id}/play`, {
      method: 'POST',
    });
  },

  toggleLike: async (id: number): Promise<{ podcastId: number; isLiked: boolean }> => {
    return request<{ podcastId: number; isLiked: boolean }>(`/podcasts/${id}/like`, {
      method: 'POST',
    });
  },

  deletePodcast: async (id: number): Promise<void> => {
    return request<void>(`/podcasts/${id}`, {
      method: 'DELETE',
    });
  },
};
