# PROJECT_STATUS.md — Hồ Sơ Trạng Thái & Kiến Trúc Hệ Thống

> **Tài liệu sống (Single Source of Truth)** cho dự án **Hành Thực Lục (EduLMS — Website Vinh danh & Quản trị Đào tạo)**.
> Cập nhật lần cuối: **2026-12-01**
>
> **Mục đích:** Bất kỳ lập trình viên hoặc AI assistant nào khi tiếp nhận dự án (qua GitHub hoặc môi trường mới) chỉ cần đọc file này cùng [`DESIGN_RULES.md`](./DESIGN_RULES.md) là nắm ngay kiến trúc, toàn bộ tính năng hiện có, những thay đổi mới nhất và các điểm tồn đọng cần cải thiện.

---

## 1. Tổng Quan Dự Án & Tech Stack

- **Tên ứng dụng:** Hành Thực Lục — Hệ thống Báo cáo hằng ngày, Thi đua Vinh danh & Quản trị Đào tạo (EduLMS).
- **Frontend:** React 19, TypeScript (`tsc --noEmit`), Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`.
- **Backend / Database / Auth:** Firebase Authentication (Google Sign-In + Email/Password + Email Verification) & Cloud Firestore (offline persistent cache + multi-tab sync).
- **PWA & Tiện ích:** `vite-plugin-pwa` (Workbox offline cache + `version.json` update watcher), `exceljs` (nhập/xuất Excel báo cáo & nhân sự).
- **File cấu hình cốt lõi:**
  - `firebase-applet-config.json` — Cấu hình Firebase project (`gen-lang-client-0471372305`).
  - `src/firebase.ts` — Khởi tạo Auth + Firestore. Mặc định dùng database `(default)` (có thể ghi đè qua biến môi trường `VITE_FIRESTORE_DATABASE_ID` khi deploy Vercel hoặc trỏ tới database riêng trong `firebase-applet-config.json`).
  - `firestore.rules` — Quy tắc bảo mật phân quyền 7 cấp & kiểm tra schema dữ liệu. **Mỗi khi sửa file này phải deploy lại lên Firestore.**
  - `firebase-blueprint.json` — Bản thiết kế schema Firestore.
  - `DESIGN_RULES.md` — Quy chuẩn UI ưu tiên mobile ít cuộn (Minimal-Scroll, bảng ma trận ngang, compact spacing).
  - `vite.config.ts` — Cấu hình PWA, plugin tạo `/version.json`, build output.
- **Lệnh chạy & kiểm tra:**
  - Chạy dev: `npm run dev` (cổng `3000`)
  - Kiểm tra kiểu TypeScript: `npm run lint` (`tsc --noEmit`)
  - Build production: `npm run build` (`vite build`)

---

## 2. Kiến Trúc Tổ Chức & Phân Quyền 7 Cấp (RBAC)

### 2.1. Cây phân cấp đơn vị
```text
Cụm Sion (OrgCluster)
 └── Sion / Công ty (Company)
      └── Địa vực (Region) — nhóm nhiều Khu vực trong 1 Sion
           └── Khu vực (Area) — định danh duy nhất theo (companyCode, code)
                └── Đội / Uni (unitCode)
                     └── Thành viên / TĐ (Member / UserAccount)
```

### 2.2. Ma trận phân quyền 7 cấp (`UserRole` — `src/types/edulms.ts`, `src/utils/rbac.ts`)

| Cấp | Role Key | Tên hiển thị | Phạm vi dữ liệu | Quyền sửa Sion / KV & Đào tạo nổi bật |
|---:|---|---|---|---|
| **7** | `SUPER_ADMIN` | Quản trị Tổng (HT) | Toàn hệ thống | Toàn quyền cấu hình, gán quyền đến cấp 7, **xóa hẳn** tài khoản & bản ghi `users` trùng |
| **6** | `ADMIN` | Admin (HT) | Toàn hệ thống | Duyệt/từ chối đăng ký, quản trị danh mục, gán quyền đến cấp 5, ẩn (`REJECTED`) bản ghi trùng |
| **5** | `MANAGER` | Quản lý Cụm (QL Cụm) | Cụm Sion / danh sách Sion / KV được cấp | **Đổi Sion/KV của bản thân & thành viên cấp dưới**; thấy **Kho Giáo trình mẫu**; xuất Excel |
| **4** | `SION_LEADER` | TS, NQ | Sion phụ trách | **Đổi Sion/KV của bản thân & thành viên cấp dưới**; thấy **Kho Giáo trình mẫu**; xuất Excel |
| **3** | `AREA_LEADER` | Quản lý Khu vực (Gru) | Khu vực được cấp | **Chỉ được sửa Tên Khu vực (`name`)** của KV mình (khóa Sion & Mã KV); không đổi Sion/KV của thành viên |
| **2** | `UNI_LEADER` | Trưởng Đội / Uni (Uni) | Đội / Uni trong KV mình | Xem & quản lý điểm/thành viên trong Đội/Uni; không đổi Sion/KV |
| **1** | `MEMBER` | Thành viên (TĐ) | Cá nhân + BXH Top 15 chung | Tự báo cáo, cập nhật Sổ tay MĐ, Lịch làm việc, Nhật ký cá nhân; khóa sửa Sion/KV |

> **Bootstrap Super Admin:** Email trong `BOOTSTRAP_SUPER_ADMIN_EMAILS` (`src/firebase.ts` & `firestore.rules`) tự động nhận cấp 7 khi đăng nhập với email đã xác thực.
> **Bảo mật PIN 6 số:** Tài khoản cấp quản lý / người dùng đã cài PIN phải qua `SecurityGateScreen` khi mở phiên mới; hỗ trợ Admin/SuperAdmin đặt lại PIN.

---

## 3. Bản Đồ Toàn Bộ Tính Năng Hiện Có (Feature → File Mapping)

### 3.1. Xác thực, Đăng ký, Duyệt tài khoản & PIN Bảo mật
- **Đăng nhập / Đăng ký:** Google Sign-In hoặc Email + Mật khẩu (có gửi & kiểm tra email verification), chọn Sion/Khu vực/Ban ngành/Đội Uni hoặc tự tạo Khu vực mới khi đăng ký — `src/components/AuthModal.tsx`, `src/firebase.ts`.
- **Cổng khóa PIN 6 số:** Hash PIN lưu trên `users/{uid}`, yêu cầu mở khóa khi cần — `src/components/SecurityGateScreen.tsx`, `src/utils/pinSecurity.ts`.
- **Phê duyệt & Phân quyền:** Hàng đợi `PENDING`, cấp quyền trước qua `role_claims/{email}` + `system_config/roles`, khử trùng Gmail chờ duyệt và tự động dọn các bản ghi `PENDING` trùng Gmail khi duyệt/từ chối/cấp quyền trước — `src/components/RoleManagementTab.tsx`, `src/App.tsx`, `src/utils/registrationAlert.ts`.

### 3.2. Trang chủ, Vinh danh & Sự kiện Thi đua
- **Trang chủ & Lối tắt (`ENTRY`):** Banner slide chiến dịch, thẻ lối tắt nhanh, bảng tiến độ, thẻ tính năng, ticker cổ vũ — `src/App.tsx`, `src/components/HeroBanner.tsx`.
- **Bảng Vinh danh (`HONORS`):** KPI tổng quan (`KpiCards.tsx`), Bục Top 3 (`PodiumTop3.tsx`), Thống kê theo Khu vực & Sion (`RegionalStats.tsx`, `RegionalDetailModal.tsx`), Bảng Xếp hạng cá nhân lọc theo RBAC (`LeaderboardTable.tsx`), Chi tiết thành viên (`DetailModal.tsx`), Biểu đồ xu hướng (`TrendingChartsModal.tsx`), Thể lệ (`RulesModal.tsx`), Huy hiệu (`src/utils/badgeCalculator.ts`).
- **Trung tâm Sự kiện (`EVENT_HUB`):** Xem các đợt Lễ hội / Event đang mở, trọng số điểm riêng, danh sách thí sinh tham gia — `src/components/EventHubPage.tsx`.

### 3.3. Báo cáo Hằng ngày & Mục tiêu Định kỳ
- **Nhập báo cáo 7 chỉ số:** `KN`, `Thăm`, `GM`, `ĐT`, `HH`, `KT`, `WS New` theo ngày, kèm mục tiêu Ngày / Tháng / Năm — `src/components/DailyReportSection.tsx`, `src/utils/scoringEngine.ts`.
- **Tổng hợp Báo cáo (`REPORT_OVERVIEW`):** Thống kê theo ngày/tuần/tháng/năm trong phạm vi RBAC — `src/components/DailyReportOverviewPage.tsx`.

### 3.4. Hệ thống Đào tạo Giáo dục: LMS & CMS
- **LMS (`EDU_LMS` — Lộ trình cố định TH):**
  - Sheet 1 quản lý thiết kế theo mẫu bảng hiện đại (lọc theo lộ trình `TĐM`, `TĐ1`, `TĐ2`, `NTĐ`, theo dõi trạng thái Tham gia / Hoàn thành, không có nút Xuất Excel).
  - Mobile tối ưu bảng 1 dòng gọn, chữ `Thăm` viết gọn, cố định tiêu đề bảng khi cuộn — `src/components/EduLmsPage.tsx`, `src/utils/eduAnalytics.ts`.
- **CMS (`EDU_CMS` — Giáo dục trực tiếp & Điểm danh):**
  - Chia 2 nhóm đối tượng chính: **TĐM-2** (2 bài/tháng) và **NTĐ** (đã đổi nhãn từ `NGV` sang `NTĐ`, giữ nguyên danh sách nhân sự cũ, 2 bài/tháng).
  - Mục đích điểm danh giáo dục (không có mục tải xuống / Xuất Excel).
  - Tab **Kho Giáo trình mẫu** chỉ hiển thị cho **Cấp 4 trở lên** để soạn & tái sử dụng giáo trình.
  - Bảng mobile responsive gọn 1 dòng, rõ cột Tham gia / Hoàn thành, cố định tiêu đề & cột tên khi cuộn — `src/components/EduCmsPage.tsx`.
- **Đề mục đang chờ nội dung:** `Học viện Elohim` (`EDU_ELOHIM_ACADEMY`) và `Trường học NGV nam, nữ` (`EDU_NGV_SCHOOL`) trong menu Giáo dục — hiện là trang placeholder chờ bổ sung chương trình.

### 3.5. Sổ tay MĐ, Lịch làm việc & Kế hoạch cá nhân
- **Sổ tay MĐ (`DISCIPLES`):** Theo dõi hành trình từng MĐ (biệt danh, độ tuổi, nghề nghiệp, đặc điểm, 9 bước tiến trình `KN → WS / Dừng`) theo quyền sở hữu & giám sát — `src/components/DisciplesPage.tsx`. Hỗ trợ **Đường dây nóng "Cần chia sẻ gấp"**: chủ sở hữu & Cấp 2–3 (`UNI_LEADER`, `AREA_LEADER`) bấm báo gấp; tự động nổ cảnh báo real-time (Banner, Chuông Header, Badge Menu, Âm báo & Browser Notification) **riêng cho GRU (`AREA_LEADER`) & TS/NQ (`SION_LEADER`) thuộc Sion/KV đó** (không báo lên QL Cụm / Admin). Khi GRU/TS/NQ bấm **Bố trí chia sẻ** (`ASSIGNED`), tự tắt khỏi bộ đếm cảnh báo đỏ và giữ thẻ trạng thái `"Đã bố trí: [Tên]"` tới khi bấm **Hoàn tất** (`RESOLVED`).
- **Lịch làm việc tuần (`WORK_SCHEDULE`):** Bảng ma trận CN–T7 (3 buổi Sáng/Chiều/Tối + lịch WS), xem lịch của cấp dưới theo RBAC, xuất Excel — `src/components/WorkSchedulePage.tsx`, `src/utils/workScheduleExporter.ts`.
- **Kế hoạch cá nhân riêng tư:** Gắn trong Hồ sơ cá nhân (`PROFILE`) — `src/components/PersonalPlannerSection.tsx`.

### 3.6. Hồ sơ cá nhân, Nhật ký Hương Khí (Cảm tạ) & Turbo
- **Hồ sơ cá nhân (`PROFILE`):** Đổi ảnh đại diện/ảnh bìa (tự nén client qua `src/utils/imageUtils.ts`), tiểu sử, đổi mật khẩu/PIN; Cấp 4+ được đổi Sion/Khu vực/Ban ngành/Uni của bản thân — `src/components/ProfilePage.tsx`.
- **Nhật ký Hương Khí 24h & Nhật ký Turbo (`JOURNAL_CHEER`):** Đăng bài chia sẻ cảm tạ công khai 24h, thả cảm xúc (`heart`, `pray`, `praise`, `fire`, `blessing`, `like`), bình luận, ẩn danh/viết tắt tác giả theo cấu hình, lọc/mã hóa từ nhạy cảm — `src/components/GratitudeCheerPage.tsx`, `src/utils/cheerPrivacy.ts`, `src/utils/wordEncoder.ts`.

### 3.7. Bảng Điều khiển Quản trị (`ADMIN`) & Excel
- **Quản trị toàn diện:**
  - `AdminPanel.tsx` — Điều phối tất cả tab quản trị (Thi đua, Event, Giao diện, Tổ chức, Nhân sự, Phân quyền, Excel Sync).
  - `AdminScoringAppearanceTab.tsx` — Bảng điểm mặc định 7 chỉ số, Font chữ, Cỡ chữ, Logo, Bố cục Trang chủ / LLV / Vinh danh / Trang Cổ vũ.
  - `AdminBannerEventTab.tsx` — Quản lý slide Banner & CRUD Sự kiện Event.
  - `AdminRegionsTab.tsx` — Quản lý Địa vực trung gian giữa Sion và Khu vực.
  - `AdminVocabularyTab.tsx` — Cấu hình bộ từ điển mã hóa từ nhạy cảm.
- **Nhập / Xuất Excel:** `src/utils/excelManager.ts`, `src/utils/reportExporter.ts`, `src/utils/excelWorkbookHelper.ts`, `src/utils/workScheduleExporter.ts`, `src/utils/cmsExcelExporter.ts` (đã ẩn nút xuất Excel khỏi giao diện LMS/CMS theo yêu cầu).

### 3.8. PWA, Offline & Cập nhật phiên bản
- Hiển thị trạng thái mất mạng (`OfflineIndicator.tsx`), nút cài đặt App PWA (`PWAInstallButton.tsx`, `usePWAInstall.ts`), tự kiểm tra `/version.json` để thông báo làm mới khi có bản deploy mới (`AppUpdateWatcher.tsx`, `appUpdater.ts`), Error Boundary (`AppErrorBoundary.tsx`).

---

## 4. Cơ Sở Dữ Liệu Firestore (`firestore.rules` & `src/data/cloudStore.ts`)

| Collection | Mục đích | Quyền truy cập chính |
|---|---|---|
| `users/{uid}` | Hồ sơ tài khoản, `role`, `approvalStatus`, `pinHash`, `managed*` | User đọc/sửa hồ sơ mình (Cấp 4+ tự sửa Sion/KV); Cấp 2–5 đọc & cấp quyền cấp dưới (Cấp 4+ đổi được Sion/KV cấp dưới); Admin/SuperAdmin quản lý; chỉ SuperAdmin xóa |
| `role_claims/{email}` | Phân quyền gán trước theo email | User tự đọc email của mình; SuperAdmin ghi/xóa |
| `system_config/{id}` | Cấu hình hệ thống (`roles`, `banner`, `scoring`, `appearance`, `security`, `vocabulary`, `clusters`, `org_sync`) | Đọc công khai / đã duyệt tùy doc; Admin/SuperAdmin ghi |
| `companies`, `areas`, `regions`, `departments` | Danh mục cơ cấu tổ chức | Đọc mở cho dropdown đăng ký; Cấp 4–5 sửa Sion/KV/Địa vực trong phạm vi; Cấp 3 `AREA_LEADER` sửa được Tên KV mình |
| `members/{id}` | Thành viên bảng xếp hạng & điểm thi đua | User đã duyệt đọc; tự cập nhật hồ sơ mình (Cấp 4+ tự đổi Sion/KV); Cấp 4–5 chuyển Sion/KV cấp dưới |
| `dailyReports`, `periodGoals` | Báo cáo 7 chỉ số hằng ngày & mục tiêu tháng/năm | Chủ sở hữu tự ghi; cấp trên đọc theo RBAC |
| `events` | Sự kiện Lễ hội & trọng số riêng | User đã duyệt đọc; Admin ghi |
| `disciples` | Sổ tay theo dõi MĐ | Chủ sở hữu ghi; cấp trên đọc/sửa theo RBAC |
| `work_schedules` | Lịch làm việc tuần (CN–T7) | Chủ sở hữu ghi; cấp trên đọc theo RBAC |
| `edu_topics`, `edu_assignments`, `edu_cms_profiles`, `edu_curriculum_templates` | Chủ đề LMS, điểm danh CMS, hồ sơ học viên, Kho Giáo trình mẫu | User đã duyệt đọc; quản lý LMS/CMS & Kho Giáo trình mẫu theo cấp |
| `huongKhi`, `turbo_journals`, `personal_planners` | Nhật ký Hương Khí 24h, Turbo riêng tư, Kế hoạch cá nhân | Hương Khí 24h công khai cho user đã duyệt; Turbo & Kế hoạch chỉ chủ sở hữu |
| `targets` | Bản ghi đối tượng cũ (legacy) | Chủ sở hữu & Admin |

---

## 5. Nhật Ký Thay Đổi Mới Nhất (Changelog — Đã Làm Tới Đâu)

### Đợt cập nhật 2026-11-30 → 2026-12-01 (Mới nhất)
1. **Phân quyền sửa Sion / Khu vực (`firestore.rules`, `ProfilePage.tsx`, `RoleManagementTab.tsx`, `AdminPanel.tsx`, `App.tsx`):**
   - Mở quyền cho **Cấp 4 trở lên** (`SION_LEADER`, `MANAGER`, `ADMIN`, `SUPER_ADMIN`) tự đổi Sion/Khu vực/Ban ngành/Uni của bản thân và chuyển Sion/Khu vực cho thành viên cấp dưới.
   - Giữ nguyên quyền **Cấp 3 (`AREA_LEADER` — Gru)** sửa **Tên Khu vực** của KV phụ trách (khóa Sion và Mã KV), đồng thời khóa sửa Sion/Khu vực của bản thân & thành viên với Cấp 1–3.
   - Đã deploy `firestore.rules` tương ứng lên Firestore.
2. **Xử lý lỗi 2 Gmail giống nhau khác họ tên trong thông báo xét duyệt (`edulms.ts`, `App.tsx`, `RoleManagementTab.tsx`, `AdminPanel.tsx`):**
   - Thêm hàm `dedupePendingUsersByEmail` gộp các hồ sơ `PENDING` theo Gmail chuẩn hóa (ưu tiên giữ 1 hồ sơ đầy đủ Sion/KV/PIN và mới nhất).
   - Chống nổ thông báo/âm báo/badge trùng lặp trong `App.tsx`, `AdminPanel.tsx`, `RoleManagementTab.tsx`.
   - Khi duyệt (`handleApproveUser`), từ chối (`handleRejectUser`) hoặc gán quyền trước (`handlePreAssignRole`): tự động **xóa** bản ghi `PENDING` trùng Gmail còn lại (nếu người thao tác là `SUPER_ADMIN`) hoặc **ẩn sang `REJECTED`** + vô hiệu hóa `members` tương ứng (nếu người thao tác là `ADMIN`, khớp rule chỉ `SUPER_ADMIN` được delete `users`).
3. **Đường dây nóng MĐ "Cần chia sẻ gấp" & Bố trí người chia sẻ (`firebase-blueprint.json`, `firestore.rules`, `edulms.ts`, `DisciplesPage.tsx`, `Navbar.tsx`, `App.tsx`, `registrationAlert.ts`):**
   - Thêm trạng thái hotline lên `disciples/{discipleId}` (`urgentShare`, `urgentStatus: OPEN | ASSIGNED | RESOLVED`, `urgentNote`, `urgentRequestedAt`, `urgentRequestedBy`, `assignedSharerName`, `assignedBy`, `assignedAt`, `coordinatorNote`) kèm validation & RBAC trong `firestore.rules` (đã deploy).
   - Cho phép chủ sở hữu MĐ và Cấp 2–3 (`UNI_LEADER`, `AREA_LEADER`) trong phạm vi bấm **Cần chia sẻ gấp** kèm gợi ý nhu cầu nhanh.
   - Cảnh báo real-time (Banner, Chuông Header, Badge Sidebar/BottomNav, Âm báo, Browser Notification) **chỉ gửi cho GRU (`AREA_LEADER`) & TS/NQ (`SION_LEADER`) thuộc Sion/KV tương ứng**, không làm phiền QL Cụm (`MANAGER`) hay Admin toàn hệ thống.
   - Khi GRU / TS, NQ xem đặc điểm + tiến độ + ghi chú và bấm **Bố trí chia sẻ** (`ASSIGNED`), MĐ tự động thoát khỏi bộ đếm cảnh báo đỏ và hiển thị thẻ `"Đã bố trí: [Tên]"` cho tới khi bấm **Hoàn tất** (`RESOLVED`).

### Đợt cập nhật trước đó (Edu LMS & CMS + Responsive Mobile)
3. **Tái cấu trúc LMS & CMS (`EduLmsPage.tsx`, `EduCmsPage.tsx`, `edulms.ts`):**
   - Phân tách rõ **LMS** (lộ trình cố định TH) và **CMS** (giáo dục trực tiếp cho **TĐM-2** 2 bài/tháng và **NTĐ** 2 bài/tháng, mục đích điểm danh).
   - Đổi nhãn hiển thị **`NGV` → `NTĐ`** trên toàn giao diện (giữ nguyên key dữ liệu `NGV` trong DB để không mất danh sách cũ).
   - Giới hạn tab **Kho Giáo trình mẫu** chỉ hiển thị cho **Cấp 4 trở lên**.
   - Bỏ nút **Xuất Excel** ở cả LMS và CMS.
   - Thiết kế lại **Sheet 1 Quản lý LMS** theo mẫu bảng mới với bảng màu hiện đại, viền mềm mại, độ tương phản tốt trên cả Light/Dark mode.
4. **Tối ưu giao diện bảng LMS/CMS trên Mobile (`EduLmsPage.tsx`, `EduCmsPage.tsx`):**
   - Thu gọn bảng danh sách thành viên về dạng ma trận 1 dòng, giữ tiêu đề chung, viết tắt `"Thăm viếng"` → `"Thăm"`, rút gọn ô Tên, làm rõ chữ `"Tham gia"`, `"Hoàn thành"`.
   - Cố định (`sticky`) tiêu đề bảng và cột tên/chủ đề khi cuộn trên điện thoại.

---

## 6. Lỗi Tồn Đọng, Rủi Ro & Đề Xuất Cải Thiện (Backlog / Known Issues)

1. **Tách nhỏ file quá lớn (Ưu tiên cao khi phát triển thêm):**
   - `src/App.tsx` hiện ~7.000 dòng và `src/components/AdminPanel.tsx` ~5.000 dòng, gom nhiều state/handler và JSX trong 1 file. Nên tách dần thành các custom hook (`useUsersAndAuth`, `useOrgSync`, `useEduActions`) và sub-component để tránh xung đột code & giảm rủi ro regression.
2. **Nguồn gốc tạo 2 UID cùng Gmail trong Firebase Auth:**
   - Code frontend đã xử lý khử trùng & tự dọn bản ghi `PENDING` trùng Gmail trong Firestore. Tuy nhiên để chặn triệt để việc tạo 2 UID khác nhau cho cùng 1 Gmail (ví dụ đăng ký Email/Pass rồi đăng nhập Google), cần kiểm tra bật tùy chọn **"One account per email address"** trong *Firebase Console → Authentication → Settings → User account linking*.
3. **Đồng bộ Database ID khi deploy ngoài AI Studio (Vercel / Self-host):**
   - `src/firebase.ts` mặc định dùng `'(default)'` nếu không đặt `VITE_FIRESTORE_DATABASE_ID`, trong khi `firebase-applet-config.json` đang cấu hình `firestoreDatabaseId: "ai-studio-remixedulmswebsi-2c60fea7-29ec-495d-9e10-8a4574b3d406"`. Khi deploy sang môi trường khác, cần kiểm tra rõ biến môi trường `VITE_FIRESTORE_DATABASE_ID` để không kết nối nhầm database.
4. **Hai đề mục Edu chưa có nội dung thực tế:**
   - `EDU_ELOHIM_ACADEMY` (*Học viện Elohim*) và `EDU_NGV_SCHOOL` (*Trường học NGV nam, nữ*) trong `src/App.tsx` hiện mới là màn hình chờ (placeholder).
5. **Tối ưu lượt đọc Firestore trên gói Spark:**
   - `useCloudCollection` và `onSnapshot` đang subscribe toàn bộ `members`, `users`, `dailyReports` theo phiên. Khi quy mô nhân sự tăng lớn (> 500–1.000 người dùng hoạt động/ngày), cân nhắc query lọc theo `companyCode`/`areaCode` ở tầng Firestore hoặc phân trang/tổng hợp định kỳ để tiết kiệm quota đọc.
6. **Chưa có bộ Test tự động & Còn file cũ/thừa ở root:**
   - Hiện mới có kiểm tra `tsc --noEmit` và `vite build`; chưa có unit test cho `rbac.ts`, `scoringEngine.ts`, `firestore.rules`.
   - Cần chú ý `firebase-blueprint.json` vẫn còn vài mô tả ghi `NGV` thay vì `NTĐ`; file `edulms_modified_files.zip` ở thư mục gốc nên cân nhắc loại bỏ khỏi Git nếu không dùng; `HUONG-DAN-CAP-NHAT.md` đã được đánh dấu lỗi thời.

---

## 7. Quy Ước Bảo Trì Tài Liệu (Dành cho các lần chỉnh sửa tiếp theo)

Mỗi khi hoàn thành một tính năng mới, sửa lỗi hoặc trước khi `git push`:
1. **Cập nhật Mục 5 (Changelog):** Ghi ngắn gọn ngày sửa, nội dung thay đổi và các file chính đã đụng.
2. **Cập nhật Mục 3 & Mục 4:** Bổ sung nếu có tab/component hoặc collection/rule Firestore mới; ghi rõ đã `deploy` `firestore.rules` hay chưa.
3. **Cập nhật Mục 6 (Known Issues / Backlog):** Gạch bỏ lỗi đã fix xong và thêm ngay lưu ý/rủi ro mới phát sinh (nếu có).
