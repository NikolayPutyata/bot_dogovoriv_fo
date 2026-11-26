import type { DocStatus, DocType, Role } from './status.js';

export type AccessStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface MeResponse {
  user: { id: number; firstName: string; username?: string };
  isAdmin: boolean;
  role: 'admin' | Role | null;
  access: AccessStatus;
  /** Номер, яким людина поділилася кнопкою Telegram (null — ще не ділилася). */
  phone: string | null;
  fullName: string | null;
}

export interface PersonDto {
  tgUserId: number;
  name: string;
  role?: Role;
}

export interface DocDto {
  id: string;
  seq: number;
  type: DocType;
  contractNumber: string;
  duNumber?: string;
  counterparty: string;
  status: DocStatus;
  createdAt: string;
  createdBy?: PersonDto;
  holder?: PersonDto & { role: Role };
  pending?: { fromTgId: number; fromName: string; toTgId: number; toName: string; at: string };
  sk?: PersonDto & { acceptedAt: string };
  processed?: PersonDto & { at: string };
  legalBy?: PersonDto & { acceptedAt: string };
  lastFo?: PersonDto;
  lastReturn?: { by: string; role: Role; reason: string; comment?: string; at: string };
  stageAt: string;
  finalAt?: string;
}

export interface MyDocsResponse {
  incoming: DocDto[];
  holding: DocDto[];
  outgoing: DocDto[];
}

export interface CreateDocResponse {
  doc: DocDto;
  duplicates: number;
}

export interface HistoryEvent {
  at: string;
  action: 'created' | 'sent' | 'accepted' | 'rejected' | 'cancelled' | 'processed' | 'rework';
  by: { tgUserId: number; name: string; role: Role | 'admin' };
  to?: PersonDto;
  status?: DocStatus;
  reason?: string;
  comment?: string;
}

export interface AccessDto {
  id: string;
  tgUserId: number;
  phone: string;
  fullName: string;
  role: Role;
  tgName: string;
  tgUsername?: string;
  status: Exclude<AccessStatus, 'none'>;
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
}

export interface SummaryRow {
  tgUserId: number;
  name: string;
  role: Role | null;
  holding: number;
  incoming: number;
  byStatus: Partial<Record<DocStatus, number>>;
}

export interface DocListResponse {
  items: DocDto[];
  counts: Partial<Record<DocStatus, number>>;
}

export interface ApiError {
  error: string;
}
