import { api, apiUpload, WEB_BASE_URL } from '@/lib/api/alsorayiaClient';
import { isAxiosError } from 'axios';

export const IDENTITY_REQUIRED_CODE = 'IDENTITY_REQUIRED_FOR_INVITATIONS';
export const PROFILE_INCOMPLETE_CODE = 'PROFILE_INCOMPLETE_FOR_INVITATIONS';
export const UNDERAGE_CODE = 'UNDERAGE_FOR_INVITATIONS';

export type InvitationChannel = 'whatsapp' | 'push';
export type InvitationRecipientType = 'persons' | 'group' | 'external';

export interface InvitationsApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  code?: string;
  data?: T;
  errors?: Record<string, string[]> | null;
}

export interface InvitationPersonFlags {
  has_whatsapp: boolean;
  selectable: boolean;
  is_deceased: boolean;
}

export interface InvitationPersonBrief {
  id: number;
  first_name: string;
  photo_url?: string | null;
  // مفاتيح بديلة قد يرجعها الباك إند في بعض المسارات
  photo?: string | null;
  avatar?: string | null;
  image?: string | null;
  full_name?: string | null;
  name?: string | null;
}

export interface InvitationTreeNode extends InvitationPersonFlags {
  id: number;
  first_name: string;
  photo_url: string | null;
  gender?: string | null;
  whatsapp_descendant_count: number;
  expandable: boolean;
  children: InvitationTreeNode[];
}

export interface InvitationSearchPerson extends InvitationPersonFlags {
  id: number;
  first_name: string;
  full_name?: string;
  photo_url: string | null;
  gender?: string | null;
}

export interface InvitationTreePickerData {
  tree: InvitationTreeNode[];
  flags?: Record<
    string,
    {
      has_whatsapp: boolean;
      selectable: boolean;
      whatsapp_descendant_count: number;
      expandable: boolean;
    }
  >;
}

export type CreativeTextFormat = { bold?: boolean; italic?: boolean; underline?: boolean };
export type CreativeInlineText = CreativeTextFormat & { offsetX?: number; offsetY?: number; fontSize?: number };
export type CreativeTextBox = CreativeTextFormat & {
  x: number; y: number; width: number; height: number; fontSize: number;
  inline?: Record<string, CreativeInlineText>;
};
export type CreativeTextLayout = Record<string, CreativeTextBox>;
export type CreativeCardField = {
  key: string; label: string; sample: string; box: CreativeTextBox;
  kind?: 'variable' | 'text';
  segments?: { key: string; text: string; label: string; variable: boolean }[];
};
export type CreativeDesignMode = 'ready' | 'overlay' | 'artwork' | 'web_artwork';

export interface InvitationTemplate {
  key: string;
  name: string;
  title: string;
  body: string;
  card_fields?: CreativeCardField[];
  overlay_fields?: CreativeCardField[];
}

export interface InvitationGroup {
  id: number;
  name: string;
  description: string | null;
  persons_count: number;
  persons: InvitationPersonBrief[];
}

export interface InvitationSendResult {
  id: number;
  status: string;
  whatsapp_jobs: number;
  push_jobs: number;
}

export type InvitationResponse = 'accepted' | 'declined';

export interface InvitationLogRecipient {
  id: number;
  person_id?: number | null;
  recipient_name?: string | null;
  recipient_phone?: string | null;
  invitation_response?: InvitationResponse | null;
  person?: InvitationPersonBrief | null;
  // قد يرجع التفصيل الصورة أو حالة التسليم على مستوى المستلم مباشرة
  photo_url?: string | null;
  photo?: string | null;
  avatar?: string | null;
  status?: string | null;
  delivered_at?: string | null;
  sent_at?: string | null;
}

export type InvitationLogDirection = 'outgoing' | 'incoming';

type InvitationLogTypography = {
  font_family?: 'tajawal' | 'amiri' | null;
  font_weight?: 'regular' | 'bold' | null;
};

export interface InvitationLog extends InvitationLogTypography {
  media_type?: string | null;
  media_url?: string | null;
  id: number;
  title: string | null;
  body: string;
  channels: InvitationChannel[] | string[] | null;
  status: string;
  created_at: string;
  sent_at?: string | null;
  sender_name?: string | null;
  invitation_response?: InvitationResponse | null;
  targeting_filters?: (InvitationLogTypography & { requires_approval?: boolean }) | null;
  recipients?: InvitationLogRecipient[];
  recipients_count?: number | null;
  delivered_count?: number | null;
  sent_count?: number | null;
}

export interface InvitationLogsPage {
  data: InvitationLog[];
  current_page: number;
  last_page: number;
  total?: number;
  per_page?: number;
}

export interface PreviewInvitationInput {
  font_family?: 'tajawal' | 'amiri';
  font_weight?: 'regular' | 'bold';
  person_id?: number;
  external_name?: string;
  external_phone?: string;
  external_country_code?: string;
  title?: string;
  background_id?: number;
  creative_id?: number;
  creative_edit_source?: string;
  creative_text_styles?: Record<string, CreativeTextStyle>;
  personal_design?: PersonalCreativeDraft;
  body?: string;
  template_key?: string;
  template_vars?: Record<string, string>;
}

export interface InvitationBackground {
  id: number;
  name?: string | null;
  image_url?: string | null;
  is_template?: boolean;
}

export interface MyInvitationBackground extends InvitationBackground {
  status: string;
  status_label?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
}

export type CreativeArtworkEdit = { x: number; y: number; width: number; height: number; text: string };
export type CreativeUploadField = CreativeArtworkEdit & {
  id: number; label: string; fontFamily: 'tajawal' | 'amiri'; fontSize: number; bold: boolean;
  alignment: 'right' | 'center' | 'left'; color: string;
};
export type CreativeTextStyle = Partial<Pick<CreativeUploadField, 'fontSize' | 'color' | 'fontFamily' | 'alignment' | 'bold'>>;
export type CreativeTextField = { key: string; label: string; default_text: string }
  & Partial<Pick<CreativeUploadField, 'x' | 'y' | 'width' | 'height' | 'fontSize' | 'color' | 'fontFamily' | 'alignment' | 'bold'>>;

export interface CreativeTemplate {
  invitation_type?: string | null;
  design_mode?: CreativeDesignMode;
  variable_keys?: string[];
  editable_text_fields?: CreativeTextField[];
  id: number;
  name?: string | null;
  image_url?: string | null;
  preview_image_url?: string | null;
  editable_image_url?: string | null;
  artwork_revision?: string | null;
  layer_editor_available?: boolean;
}

export interface MyCreativeTemplate extends CreativeTemplate {
  status: string;
  status_label?: string | null;
  rejection_reason?: string | null;
  awaits_publication_consent?: boolean;
  created_at?: string;
}

export function resolveCreativeArtworkUrl(url: string): string {
  const source = new URL(url, WEB_BASE_URL);
  const backend = new URL(api.defaults.baseURL ?? WEB_BASE_URL);
  const generatedOnBackend = /^\/storage\/(?:creative-templates|notifications\/cards)\//.test(source.pathname);
  const localHost = /^(?:localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)$/i.test(source.hostname);
  if (generatedOnBackend && (source.host === backend.host || source.origin === new URL(WEB_BASE_URL).origin || localHost)) {
    return `${backend.origin}${source.pathname}${source.search}`;
  }

  return source.href;
}

export function creativeArtworkSource(uri: string) {
  const headers: Record<string, string> | undefined = /ngrok/i.test(uri) ? { 'ngrok-skip-browser-warning': 'true' } : undefined;
  return { uri, headers };
}

export function creativePreviewImage(creative: CreativeTemplate, failedUrls: readonly string[] = []) {
  for (const url of [creative.preview_image_url, creative.image_url]) {
    if (!url) continue;
    const uri = resolveCreativeArtworkUrl(url);
    if (!failedUrls.includes(uri)) return creativeArtworkSource(uri);
  }
  return null;
}

export interface SendInvitationInput {
  font_family?: 'tajawal' | 'amiri';
  font_weight?: 'regular' | 'bold';
  channels: InvitationChannel[];
  recipient_type: InvitationRecipientType;
  person_ids?: number[];
  group_id?: number | null;
  external_name?: string;
  external_phone?: string;
  external_country_code?: string;
  title?: string | null;
  background_id?: number | null;
  creative_id?: number | null;
  creative_edit_source?: string;
  creative_text_styles?: Record<string, CreativeTextStyle>;
  personal_design?: PersonalCreativeDraft;
  body?: string;
  template_key?: string | null;
  template_vars?: Record<string, string>;
  exclude_deceased?: boolean;
}

export interface CreateGroupInput {
  name: string;
  description?: string | null;
  person_ids?: number[];
}

export interface UpdateGroupInput {
  name?: string;
  description?: string | null;
  person_ids?: number[];
}

const skipHandler = { skipGlobalErrorHandler: true } as const;

function asApiResponse<T>(data: unknown, fallbackMessage: string): InvitationsApiResponse<T> {
  return (data ?? { success: false, message: fallbackMessage }) as InvitationsApiResponse<T>;
}

async function request<T>(
  fallback: string,
  fn: () => Promise<unknown>
): Promise<InvitationsApiResponse<T>> {
  try {
    const data = await fn();
    // apiUpload قد يرجع null عند رد غير JSON — نعتبره فشل اتصال
    if (!data) return { success: false, message: 'تعذّر الاتصال بالخادم.' };
    return asApiResponse<T>(data, fallback);
  } catch (err: unknown) {
    if (isAxiosError(err) && err.response?.data) {
      return err.response.data as InvitationsApiResponse<T>;
    }
    if (isAxiosError(err) && (err.code === 'ECONNABORTED' || err.message?.includes('timeout'))) {
      return { success: false, message: 'انتهت مهلة الاتصال بالخادم (قد يكون يعالج الدعوة). تحقق من سجل الإرسال قبل إعادة المحاولة حتى لا تتكرر الدعوة.' };
    }
    return { success: false, message: 'تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.' };
  }
}

export function extractInvitationError(res: InvitationsApiResponse<unknown> | null): string {
  if (!res) return 'تعذّر الاتصال بالخادم.';
  if (res.message) return res.message;
  if (res.errors) {
    const firstKey = Object.keys(res.errors)[0];
    if (firstKey && res.errors[firstKey]?.[0]) return res.errors[firstKey][0];
  }
  return 'حدث خطأ غير متوقع.';
}

export function isIdentityRequired(res: InvitationsApiResponse<unknown> | null): boolean {
  return res?.code === IDENTITY_REQUIRED_CODE;
}

export function isProfileIncomplete(res: InvitationsApiResponse<unknown> | null): boolean {
  return res?.code === PROFILE_INCOMPLETE_CODE;
}

export function isUnderageBlocked(res: InvitationsApiResponse<unknown> | null): boolean {
  return res?.code === UNDERAGE_CODE;
}

/** أي منع من الباك إند (هوية / بيانات ناقصة / عمر) يستوجب إظهار بوابة بدل الكومبوزر */
export function isInvitationBlocked(res: InvitationsApiResponse<unknown> | null): boolean {
  return isIdentityRequired(res) || isProfileIncomplete(res) || isUnderageBlocked(res);
}

export function resolveInvitationPhotoUrl(raw?: string | null): string | null {
  const u = raw?.trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) {
    if (u.includes('localhost') || u.includes('127.0.0.1')) {
      const base = WEB_BASE_URL.replace(/\/$/, '');
      return u.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, base);
    }
    return u;
  }
  const base = WEB_BASE_URL.replace(/\/$/, '');
  return `${base}/${u.replace(/^\//, '')}`;
}

/** يستخرج صورة الشخص مهما اختلف اسم المفتاح بين المسارات */
export function resolvePersonPhoto(person?: InvitationPersonBrief | null): string | null {
  if (!person) return null;
  const raw =
    person.photo_url ?? person.photo ?? person.avatar ?? person.image ?? null;
  return resolveInvitationPhotoUrl(raw);
}

/** صورة المستلم: من الكائن نفسه أولاً ثم من الشخص المرتبط */
export function recipientPhotoUrl(r?: InvitationLogRecipient | null): string | null {
  if (!r) return null;
  const direct = resolveInvitationPhotoUrl(
    (r as any).photo_url ?? (r as any).photo ?? (r as any).avatar ?? null
  );
  if (direct) return direct;
  return resolvePersonPhoto(r.person);
}

/** اسم العرض للمستلم */
export function recipientDisplayName(r?: InvitationLogRecipient | null): string {
  if (!r) return 'ضيف';
  return (
    r.person?.first_name ||
    (r.person as any)?.full_name ||
    (r.person as any)?.name ||
    r.recipient_name ||
    (r.recipient_phone ? `ضيف (${r.recipient_phone})` : 'ضيف خارجي')
  );
}

const COMPLETED_STATUSES = new Set(['sent', 'completed', 'delivered', 'done']);

/** هل الدعوة مكتملة فعلاً؟ sent_at هو مصدر الحقيقة لو تأخرت حالة الخادم */
export function isLogCompleted(log?: InvitationLog | null): boolean {
  if (!log) return false;
  if (log.sent_at) return true;
  return COMPLETED_STATUSES.has((log.status || '').toLowerCase().trim());
}

/** الحالة الفعالة للعرض: لو اكتملت بتاريخ نعتبرها completed حتى لو النص متأخر */
export function effectiveLogStatus(log?: InvitationLog | null): string {
  if (!log) return '';
  if (isLogCompleted(log)) return 'completed';
  return log.status || '';
}

const BUILTIN_PLACEHOLDERS = new Set(['name', 'first_name', 'full_name', 'sender_name']);

export function extractTemplateVarKeys(body: string): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  const re = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    const key = match[1];
    if (BUILTIN_PLACEHOLDERS.has(key) || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
}

export const TEMPLATE_VAR_LABELS: Record<string, string> = {
  hosts: 'أصحاب الدعوة',
  groom: 'اسم العريس',
  event_name: 'اسم المناسبة',
  date: 'التاريخ',
  time: 'الوقت',
  location: 'المكان',
  occasion: 'المناسبة',
  announcement_title: 'عنوان الإعلان',
  announcement_details: 'تفاصيل الإعلان',
  topic: 'الموضوع',
  deceased_name: 'اسم الفقيد',
  fund_name: 'اسم الصندوق',
  amount: 'المبلغ',
  urgent_matter: 'الأمر العاجل',
};

export function templateVarLabel(key: string): string {
  return TEMPLATE_VAR_LABELS[key] ?? key.replace(/_/g, ' ');
}

export async function fetchInvitationTemplates(): Promise<
  InvitationsApiResponse<{ templates: InvitationTemplate[] }>
> {
  return request('تعذّر جلب القوالب.', () => api.get('/v1/invitations/templates', skipHandler as any));
}

export async function fetchInvitationTreePicker(): Promise<
  InvitationsApiResponse<InvitationTreePickerData>
> {
  return request('تعذّر جلب شجرة العائلة.', () =>
    api.get('/v1/invitations/tree-picker', skipHandler as any)
  );
}

export async function searchInvitationPersons(
  q: string
): Promise<InvitationsApiResponse<{ persons: InvitationSearchPerson[] }>> {
  return request('تعذّر البحث عن الأشخاص.', () =>
    api.get('/v1/invitations/persons', { params: { q }, ...skipHandler } as any)
  );
}

export async function fetchInvitationGroups(): Promise<
  InvitationsApiResponse<{ groups: InvitationGroup[] }>
> {
  return request('تعذّر جلب المجموعات.', () => api.get('/v1/invitations/groups', skipHandler as any));
}

export async function createInvitationGroup(
  input: CreateGroupInput
): Promise<InvitationsApiResponse<{ group: InvitationGroup }>> {
  return request('تعذّر إنشاء المجموعة.', () =>
    api.post('/v1/invitations/groups', input, skipHandler as any)
  );
}

export async function fetchInvitationGroup(
  id: number
): Promise<InvitationsApiResponse<{ group: InvitationGroup }>> {
  return request('تعذّر جلب المجموعة.', () =>
    api.get(`/v1/invitations/groups/${id}`, skipHandler as any)
  );
}

export async function updateInvitationGroup(
  id: number,
  input: UpdateGroupInput
): Promise<InvitationsApiResponse<{ group: InvitationGroup }>> {
  return request('تعذّر تحديث المجموعة.', () =>
    api.put(`/v1/invitations/groups/${id}`, input, skipHandler as any)
  );
}

export async function deleteInvitationGroup(id: number): Promise<InvitationsApiResponse<null>> {
  return request('تعذّر حذف المجموعة.', () =>
    api.delete(`/v1/invitations/groups/${id}`, skipHandler as any)
  );
}

export async function attachPersonToGroup(
  groupId: number,
  personId: number
): Promise<InvitationsApiResponse<{ group: InvitationGroup }>> {
  return request('تعذّر إضافة الشخص للمجموعة.', () =>
    api.post(`/v1/invitations/groups/${groupId}/persons`, { person_id: personId }, skipHandler as any)
  );
}

export async function detachPersonFromGroup(
  groupId: number,
  personId: number
): Promise<InvitationsApiResponse<null>> {
  return request('تعذّر إزالة الشخص من المجموعة.', () =>
    api.delete(`/v1/invitations/groups/${groupId}/persons/${personId}`, skipHandler as any)
  );
}

export async function previewCreativeArtwork(
  input: PreviewInvitationInput,
  signal: AbortSignal
): Promise<InvitationsApiResponse<{ artwork_image: string }>> {
  return request('تعذّر تحديث المعاينة.', () =>
    api.post('/v1/invitations/preview-artwork', input,
      { timeout: 15000, skipRetry: true, signal, ...skipHandler })
  );
}

export async function previewInvitation(
  input: PreviewInvitationInput
): Promise<InvitationsApiResponse<{ preview: string; background?: InvitationBackground | null; creative?: CreativeTemplate | null; card_image_url?: string | null }>> {
  return request('تعذّرت معاينة الرسالة.', () => input.personal_design
    ? apiUpload('/v1/invitations/preview', personalInvitationForm(input, input.personal_design), 30000)
    : api.post('/v1/invitations/preview', input, { timeout: 30000, ...skipHandler } as any));
}

export async function sendInvitation(
  input: SendInvitationInput
): Promise<InvitationsApiResponse<{ notification: InvitationSendResult }>> {
  // مهم: المهلة 60ث لأن السيرفر يولّد البطاقة ومهام الواتساب، ومنع إعادة المحاولة التلقائية حتى لا تتكرر الدعوة
  return request('تعذّر إرسال الدعوة.', () => input.personal_design
    ? apiUpload('/v1/invitations/send', personalInvitationForm(input, input.personal_design), 90000)
    : api.post('/v1/invitations/send', input, { timeout: 60000, skipRetry: true, ...skipHandler } as any));
}

export async function fetchInvitationLogs(
  page = 1,
  direction: InvitationLogDirection = 'outgoing'
): Promise<InvitationsApiResponse<{ notifications: InvitationLogsPage }>> {
  return request('تعذّر جلب سجل الدعوات.', () =>
    api.get('/v1/invitations/logs', { params: { page, direction }, ...skipHandler } as any)
  );
}

export async function fetchInvitationLogDetail(
  id: number,
  direction: InvitationLogDirection = 'outgoing'
): Promise<InvitationsApiResponse<{ notification: InvitationLog }>> {
  return request('تعذّر جلب تفاصيل الدعوة.', () =>
    api.get(`/v1/invitations/logs/${id}`, { params: { direction }, ...skipHandler } as any)
  );
}

export async function respondToInvitation(id: number, response: InvitationResponse): Promise<
  InvitationsApiResponse<{ invitation_response: InvitationResponse }>
> {
  return request('تعذّر حفظ رد الدعوة.', () =>
    api.put(`/v1/invitations/logs/${id}/response`, { response }, skipHandler as any)
  );
}

export async function fetchBackgrounds(): Promise<
  InvitationsApiResponse<{ backgrounds: InvitationBackground[] }>
> {
  return request('تعذر جلب الخلفيات.', () =>
    api.get('/v1/invitations/backgrounds', skipHandler as any)
  );
}

export async function fetchMyBackgrounds(): Promise<
  InvitationsApiResponse<{ backgrounds: MyInvitationBackground[] }>
> {
  return request('تعذر جلب خلفياتك.', () =>
    api.get('/v1/invitations/backgrounds/mine', skipHandler as any)
  );
}

export async function uploadBackground(
  imageUri: string,
  name?: string
): Promise<InvitationsApiResponse<{ background: MyInvitationBackground }>> {
  const form = new FormData();
  form.append('image', {
    uri: imageUri,
    name: `background-${Date.now()}.jpg`,
    type: 'image/jpeg',
  } as any);
  if (name?.trim()) form.append('name', name.trim());
  return request('تعذر رفع الخلفية.', () => apiUpload('/v1/invitations/backgrounds', form));
}

export async function deleteMyBackground(id: number): Promise<InvitationsApiResponse<null>> {
  return request('تعذر حذف الخلفية.', () =>
    api.delete(`/v1/invitations/backgrounds/${id}`, skipHandler as any)
  );
}

export async function fetchCreatives(): Promise<
  InvitationsApiResponse<{ templates: CreativeTemplate[] }>
> {
  return request('تعذر جلب القوالب.', () =>
    api.get('/v1/invitations/creatives', { ...skipHandler, params: { editable_only: 1, member_fields: 1, layer_editor: 1 } } as any)
  );
}

export async function fetchMyCreatives(): Promise<
  InvitationsApiResponse<{ templates: MyCreativeTemplate[] }>
> {
  return request('تعذر جلب تصاميمك.', () =>
    api.get('/v1/invitations/creatives/mine', { ...skipHandler, params: { member_fields: 1 } } as any)
  );
}

type CreativeUploadImage = { uri: string; mimeType?: string | null; fileName?: string | null; file?: File };

export type CreativeUploadOverlay = { image: CreativeUploadImage; source?: number; x: number; y: number; size: number };
export type PersonalCreativeDraft = { revision: string; fields: CreativeUploadField[]; overlays?: CreativeUploadOverlay[] };
export type CreativeEditorSeed = {
  revision: string;
  source: string;
  fields: Record<string, Omit<CreativeUploadField, 'id'> & { wrap?: boolean }>;
  legacyText?: boolean;
  images: { source: number; url: string; position: Pick<CreativeUploadOverlay, 'x' | 'y' | 'size'> }[];
};

function appendCreativeImage(form: FormData, key: string, image: CreativeUploadImage) {
  const mimeType = image.mimeType || 'image/jpeg';
  form.append(key, image.file ?? ({
    uri: image.uri,
    name: image.fileName || `creative-${Date.now()}.${mimeType.split('/')[1] || 'jpg'}`,
    type: mimeType,
  } as unknown as Blob));
}

function appendCreativeOverlays(form: FormData, overlays?: CreativeUploadOverlay[]) {
  overlays?.forEach((overlay, index) => {
    const prefix = `image_overlays[${index}]`;
    if (overlay.source === undefined) appendCreativeImage(form, `${prefix}[image]`, overlay.image);
    else form.append(`${prefix}[source]`, String(overlay.source));
    form.append(`${prefix}[x]`, String(overlay.x));
    form.append(`${prefix}[y]`, String(overlay.y));
    form.append(`${prefix}[size]`, String(overlay.size));
  });
}

function creativeUploadForm(artwork: CreativeUploadImage, overlays?: CreativeUploadOverlay[]) {
  const form = new FormData();
  appendCreativeImage(form, 'image', artwork);
  appendCreativeOverlays(form, overlays);
  return form;
}

function personalInvitationForm(input: PreviewInvitationInput | SendInvitationInput, draft: PersonalCreativeDraft) {
  const form = new FormData();
  function append(key: string, value: unknown) {
    if (value == null) return;
    if (typeof value === 'object') {
      Object.entries(value).forEach(([child, entry]) => append(`${key}[${child}]`, entry));
    } else {
      form.append(key, String(typeof value === 'boolean' ? Number(value) : value));
    }
  }
  Object.entries(input).forEach(([key, value]) => {
    if (key !== 'personal_design') append(key, value);
  });
  form.append('personal_fields', JSON.stringify(draft.fields));
  form.append('personal_revision', draft.revision);
  appendCreativeOverlays(form, draft.overlays);
  return form;
}

export async function fetchCreativeEditor(id: number): Promise<InvitationsApiResponse<CreativeEditorSeed>> {
  return request('تعذّر فتح المحرّر.', () => api.get(`/v1/invitations/creatives/${id}/editor`, skipHandler as any));
}

export async function previewPersonalCreative(id: number, draft: PersonalCreativeDraft): Promise<InvitationsApiResponse<{ design: string }>> {
  const form = new FormData();
  form.append('fields', JSON.stringify(draft.fields));
  form.append('revision', draft.revision);
  appendCreativeOverlays(form, draft.overlays);
  return request('تعذّر تطبيق تعديلات الدعوة.', () => apiUpload(`/v1/invitations/creatives/${id}/editor`, form, 30000));
}

export async function previewCreativeUpload(artwork: CreativeUploadImage, fields: CreativeUploadField[], overlays?: CreativeUploadOverlay[]): Promise<
  InvitationsApiResponse<{ design: string; proof: string }>
> {
  const form = creativeUploadForm(artwork, overlays);
  form.append('fields', JSON.stringify(fields));
  return request('تعذّر تجهيز معاينة التصميم.', () => apiUpload('/v1/invitations/creatives/field-preview', form));
}

export async function uploadCreative(
  artwork: CreativeUploadImage,
  input: { name?: string; invitationType: string; publicationConsent: true; prepared?: { fields: CreativeUploadField[]; proof: string; overlays?: CreativeUploadOverlay[] } },
): Promise<InvitationsApiResponse<{ template: MyCreativeTemplate }>> {
  const form = creativeUploadForm(artwork, input.prepared?.overlays);
  if (input.name?.trim()) form.append('name', input.name.trim());
  form.append('invitation_type', input.invitationType);
  form.append('publication_consent', input.publicationConsent ? '1' : '0');
  if (input.prepared) {
    form.append('fields', JSON.stringify(input.prepared.fields));
    form.append('proof', input.prepared.proof);
  }
  return request('تعذر رفع التصميم.', () => apiUpload('/v1/invitations/creatives', form));
}

export async function consentToCreativePublication(id: number): Promise<InvitationsApiResponse<null>> {
  return request('تعذّر حفظ موافقتك.', () =>
    api.post(`/v1/invitations/creatives/${id}/publication-consent`, { publication_consent: true }, skipHandler as any)
  );
}

export async function sendInvitationWithMedia(
  input: SendInvitationInput,
  imageUri: string
): Promise<InvitationsApiResponse<{ notification: InvitationSendResult }>> {
  const form = new FormData();
  input.channels.forEach((c) => form.append('channels[]', c));
  form.append('recipient_type', input.recipient_type);
  (input.person_ids ?? []).forEach((id) => form.append('person_ids[]', String(id)));
  if (input.group_id) form.append('group_id', String(input.group_id));
  if (input.external_name) form.append('external_name', input.external_name);
  if (input.external_phone) form.append('external_phone', input.external_phone);
  if (input.external_country_code) form.append('external_country_code', input.external_country_code);
  if (input.title) form.append('title', input.title);
  if (input.font_family) form.append('font_family', input.font_family);
  if (input.font_weight) form.append('font_weight', input.font_weight);
  // مساحة الإبداع والصورة المرفقة وضعان متنافيان، لكن نمرر المعرفات إن وجدت للتوافق
  if (input.background_id) form.append('background_id', String(input.background_id));
  if (input.creative_id) form.append('creative_id', String(input.creative_id));
  if (input.creative_edit_source) form.append('creative_edit_source', input.creative_edit_source);
  Object.entries(input.creative_text_styles ?? {}).forEach(([key, style]) => {
    for (const [property, value] of Object.entries(style)) {
      if (value !== undefined) form.append(`creative_text_styles[${key}][${property}]`, String(typeof value === 'boolean' ? Number(value) : value));
    }
  });
  form.append('body', input.body ?? '');
  if (input.template_key) form.append('template_key', input.template_key);
  Object.entries(input.template_vars ?? {}).forEach(([k, v]) => form.append(`template_vars[${k}]`, v));
  form.append('media', {
    uri: imageUri,
    name: `invite-${Date.now()}.jpg`,
    type: 'image/jpeg',
  } as any);
  // مهم: الرفع عبر XMLHttpRequest (apiUpload) لأن axios/FormData يفشل في RN/Hermes، وبدون إعادة محاولة لمنع تكرار الإرسال
  return request('تعذر إرسال الدعوة بالمرفق.', () => apiUpload('/v1/invitations/send', form, 90000));
}
