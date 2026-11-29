import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

/**
 * Email Quản trị viên tổng (SUPER_ADMIN) khởi tạo (khớp với firestore.rules).
 * Khi những email này đăng nhập (Google hoặc email), tài khoản tự động được gán quyền SUPER_ADMIN.
 */
export const BOOTSTRAP_SUPER_ADMIN_EMAILS: string[] = [
  'cuongtt.tkao@gmail.com',
  'hanhchinh.na@gmail.com',
];

// Tương thích ngược với tên cũ
export const BOOTSTRAP_ADMIN_EMAILS: string[] = BOOTSTRAP_SUPER_ADMIN_EMAILS;

/** Kiểm tra nhanh email có thuộc danh sách Quản trị viên tổng khởi tạo hay không */
export function isBootstrapSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return BOOTSTRAP_SUPER_ADMIN_EMAILS.some((e) => e.toLowerCase() === clean);
}

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

/**
 * Cơ sở dữ liệu Firestore.
 * Chỉ sử dụng database "(default)" theo cấu hình chốt của hệ thống
 * (có thể ghi đè qua biến môi trường VITE_FIRESTORE_DATABASE_ID nếu cần).
 */
export const FIRESTORE_DATABASE_ID: string =
  ((import.meta as any).env?.VITE_FIRESTORE_DATABASE_ID as string | undefined) || '(default)';

export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    experimentalForceLongPolling: true,
  },
  FIRESTORE_DATABASE_ID
);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/** Đăng nhập bằng Google (Firebase Auth) */
export async function signInWithGoogle(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

/** Đăng nhập bằng email + mật khẩu */
export async function signInWithEmail(email: string, password: string): Promise<FirebaseUser> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

/** Đăng ký bằng email + mật khẩu, gửi thư xác thực email thật */
export async function registerWithEmail(email: string, password: string): Promise<FirebaseUser> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await sendEmailVerification(cred.user);
  } catch (e) {
    console.warn('Không gửi được thư xác thực email:', e);
  }
  return cred.user;
}

/** Gửi thư đặt lại mật khẩu */
export async function sendResetPasswordEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

/** Đổi mật khẩu của tài khoản đang đăng nhập (chỉ tài khoản đăng ký bằng email/mật khẩu) */
export async function changeCurrentPassword(newPassword: string): Promise<'OK' | 'NO_PASSWORD_PROVIDER'> {
  const user = auth.currentUser;
  if (!user) throw new Error('Chưa đăng nhập.');
  const hasPassword = user.providerData.some((p) => p.providerId === 'password');
  if (!hasPassword) return 'NO_PASSWORD_PROVIDER';
  await updatePassword(user, newPassword);
  return 'OK';
}

/** Gửi lại email xác thực cho tài khoản đang đăng nhập */
export async function resendVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Chưa đăng nhập.');
  await sendEmailVerification(user);
}

/** Tải lại trạng thái tài khoản Auth để cập nhật emailVerified và token mới nhất */
export async function reloadCurrentAuthUser(): Promise<{ emailVerified: boolean }> {
  const user = auth.currentUser;
  if (!user) return { emailVerified: false };
  await user.reload();
  await user.getIdToken(true);
  return { emailVerified: Boolean(user.emailVerified) };
}

/** Đăng xuất */
export async function logOutFirebase(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged };
export type { FirebaseUser };

/** Chuyển mã lỗi Firebase Auth sang tiếng Việt */
export function describeAuthError(err: any): string {
  const code: string = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Email hoặc mật khẩu không đúng.';
    case 'auth/email-already-in-use':
      return 'Email này đã có tài khoản. Hãy đăng nhập (hoặc dùng "Quên mật khẩu").';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu (tối thiểu 6 ký tự).';
    case 'auth/too-many-requests':
      return 'Thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.';
    case 'auth/network-request-failed':
      return 'Mất kết nối mạng. Vui lòng kiểm tra Internet.';
    case 'auth/operation-not-allowed':
      return 'Chưa bật phương thức đăng nhập này trong Firebase Console (Authentication > Sign-in method).';
    case 'auth/unauthorized-domain':
      return 'Tên miền web chưa được thêm vào Firebase (Authentication > Settings > Authorized domains).';
    case 'auth/popup-closed-by-user':
      return 'Cửa sổ đăng nhập đã được đóng trước khi hoàn tất.';
    case 'auth/requires-recent-login':
      return 'Vì lý do bảo mật, hãy đăng xuất, đăng nhập lại rồi thực hiện lại thao tác này.';
    default:
      return err?.message || 'Có lỗi xảy ra. Vui lòng thử lại.';
  }
}
