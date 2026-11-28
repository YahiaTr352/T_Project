import { InvitationComposer } from '@/components/invitations/InvitationComposer';
import { Colors } from '@/constants/theme';
import { fetchCreatives, previewInvitation, sendInvitation, sendInvitationWithMedia } from '@/lib/api/invitations';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('axios', () => ({ isAxiosError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo/vector-icons/MaterialIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: jest.requireActual('react-native').View,
  SafeAreaView: jest.requireActual('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/themed-text', () => ({ ThemedText: jest.requireActual('react-native').Text }));
jest.mock('@/components/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/components/ui/DatePickerField', () => ({ DatePickerField: () => null }));
jest.mock('@/components/ui/AlertModal', () => ({ CustomAlert: { alert: jest.fn() } }));
jest.mock('@/components/auth/CountryPickerModal', () => ({ CountryPickerModal: () => null }));
jest.mock('@/components/invitations/RecipientPickerModal', () => ({ RecipientPickerModal: () => null }));
jest.mock('expo-image', () => ({ Image: jest.requireActual('react-native').View }));
jest.mock('@/lib/api/alsorayiaClient', () => ({
  api: { defaults: { baseURL: 'http://127.0.0.1:8000/api' } },
  WEB_BASE_URL: 'http://127.0.0.1:8000',
}));
jest.mock('@/lib/api/invitations', () => ({
  ...jest.requireActual('@/lib/api/invitations'),
  fetchCreatives: jest.fn(async () => ({ success: true, data: { templates: [] } })),
  previewInvitation: jest.fn(),
  sendInvitation: jest.fn(),
  sendInvitationWithMedia: jest.fn(),
}));

test.each([false, true])('preview opens with placeholders and handles completion after dismissal: %s', async (dismiss) => {
  let finish!: (value: Awaited<ReturnType<typeof previewInvitation>>) => void;
  jest.mocked(previewInvitation).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  render(<InvitationComposer templates={[]} templatesLoading={false} groups={[]} colors={Colors.light} isDark={false} />);
  await act(async () => {});
  expect(fetchCreatives).toHaveBeenCalled();
  fireEvent.press(screen.getByRole('tab', { name: 'خارج العائلة' }));
  fireEvent.changeText(screen.getByLabelText('نص الرسالة'), 'دعوة تجريبية');
  fireEvent.press(screen.getByText('معاينة'));
  expect(screen.getByLabelText('جارٍ تجهيز معاينة الرسالة')).toBeOnTheScreen();

  if (dismiss) fireEvent.press(screen.getByRole('button', { name: 'إغلاق المعاينة' }));
  await act(async () => finish({ success: true, data: { preview: 'نص المعاينة النهائي' } }));
  expect(screen.queryByLabelText('جارٍ تجهيز معاينة الرسالة')).toBeNull();
  if (dismiss) {
    expect(screen.queryByText('نص المعاينة النهائي')).toBeNull();
    expect(screen.queryByText('معاينة الرسالة')).toBeNull();
  } else {
    expect(screen.getByText('نص المعاينة النهائي')).toBeOnTheScreen();
  }
  expect(sendInvitation).not.toHaveBeenCalled();
  expect(sendInvitationWithMedia).not.toHaveBeenCalled();
});
