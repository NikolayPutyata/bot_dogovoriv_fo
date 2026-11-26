// Дзеркало сервера: AUTO_WORD_GENERATOR/src/fo_journal/statuses.js

export const ROLES = ['fo', 'sk', 'legal'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = { fo: 'Працівник ФО', sk: 'Працівник СК', legal: 'Працівник ЮВ' };
export const ROLE_SHORT: Record<Role, string> = { fo: 'ФО', sk: 'СК', legal: 'ЮВ' };

export const DOC_TYPES = { contract: 'Договір', du: 'Додаткова угода (ДУ)' } as const;
export type DocType = keyof typeof DOC_TYPES;
export const DOC_TYPE_SHORT: Record<DocType, string> = { contract: 'Договір', du: 'ДУ' };

/**
 * «→» — передача в дорозі: відправник передав, отримувач ще не підтвердив.
 * to_sk · at_sk · sk_done · to_fo · at_fo · to_legal · legal (фінал, 3 міс.) · rework_to_fo · returned
 */
export const DOC_STATUSES = ['to_sk', 'at_sk', 'sk_done', 'to_fo', 'at_fo', 'to_legal', 'legal', 'rework_to_fo', 'returned'] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

export const STATUS_LABELS: Record<DocStatus, string> = {
  to_sk: 'Передається в СК',
  at_sk: 'У СК',
  sk_done: 'Оброблено СК',
  to_fo: 'Передається ФО',
  at_fo: 'У ФО',
  to_legal: 'Передається в ЮВ',
  legal: 'Прийнято ЮВ',
  rework_to_fo: 'Повертається ФО',
  returned: 'На доопрацюванні',
};

/** Хто передає далі і кому: власник документа в цьому статусі. */
export const TRANSFERS: Partial<Record<DocStatus, { byRole: Role; toRole: Role }>> = {
  sk_done: { byRole: 'sk', toRole: 'fo' },
  at_fo: { byRole: 'fo', toRole: 'legal' },
  returned: { byRole: 'fo', toRole: 'sk' },
  legal: { byRole: 'legal', toRole: 'fo' },
};

export const SK_REASONS = {
  s: 'Немає підпису або печатки',
  i: 'Неповний комплект документів',
  w: 'Помилка в номері чи контрагенті',
  o: 'Інше',
} as const;
export const LEGAL_REASONS = {
  c: 'Не заповнено дані в CRM',
  e: 'Помилка в даних CRM',
  s: 'Немає підпису або печатки',
  r: 'Помилка в реквізитах',
  o: 'Інше',
} as const;
export type ReasonMap = Record<string, string>;

export const docTitle = (d: { type: DocType; contractNumber: string; duNumber?: string }) =>
  d.type === 'du' ? `ДУ ${d.duNumber} до дог. ${d.contractNumber}` : `Договір ${d.contractNumber}`;
