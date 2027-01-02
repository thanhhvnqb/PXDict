# Task twk3d2x: feat(gateway): raise the default upload limit to 3 GB

- Task: `twk3d2x`
- Base: `main` @ `1b89ac09cb0ab7aa90168d91683c8f1dafa320e8`
- Created: 2027-01-02T15:21:55.740Z

## Brief

### Goal

Người dùng thường và admin tải lên được một từ điển có tổng dung lượng tới đúng 3 GB (3.000.000.000 byte) mà không phải chỉnh máy chủ. Mức mặc định hiện nay là 500 MB, trong khi từ điển có âm thanh hoặc hình ảnh có thể lớn hơn.

Chỉ có một cách làm hợp lý: đổi giá trị mặc định dùng chung. Cả hai màn hình tải lên đã gọi cùng một API và cùng một chỗ kiểm tra, nên không cần giới hạn riêng cho admin.

### Premises

1. Exists already: mặc định nằm ở `gateway/src/config.ts:122` (`500MB`). Đổi thành `3GB` ra đúng 3.000.000.000 byte vì `GB` là hệ thập phân (`gateway/src/config.ts:172`). `MAX_UPLOAD_BYTES` vẫn ghi đè như cũ.
2. Exists already: giới hạn tính trên tổng các tệp của một đề xuất, và chỉ từ chối khi tổng **lớn hơn** giới hạn (`gateway/src/proposals/service.ts:259-262`). Đúng 3 GB được nhận, thêm 1 byte bị từ chối với lỗi `too_large`. PWA lấy số từ máy chủ nên tự hiện "3 GB" (`pwa/src/views/DictFiles.tsx:36`).
3. Đã kiểm tra trong mã, không có giới hạn kích thước hay offset nào chặn 3 GB:
   - mỗi phần gửi tối đa 32 MiB, nên 3 GB là khoảng 90 phần (`gateway/src/proposals/service.ts:77`);
   - `Upload-Offset` nhận tới 15 chữ số (`gateway/src/proposals/routes.ts:88`);
   - kích thước tệp nhận tới `Number.MAX_SAFE_INTEGER` (`shared/src/api/proposals.ts:39`), và SQLite lưu dạng `INTEGER`;
   - thư viện đọc zip (`yauzl`) hỗ trợ ZIP64.
4. Giới hạn thời gian vẫn giữ: tải lên chưa xong bị xóa sau 24 giờ **kể từ lúc tạo**, không phải từ phần gửi cuối (`gateway/src/proposals/service.ts:706`). Để xong 3 GB trong 24 giờ cần trung bình khoảng 0,3 Mbit/s. Tài liệu sẽ ghi rõ điều này.
5. Quy tắc zip 4× giữ nguyên, nên trần bung của zip tăng từ 2 GB lên 12 GB (`gateway/src/proposals/zip.ts:32`). Lúc kiểm tra, zip và bản bung cùng nằm trên đĩa, cao nhất khoảng 15 GB. Cộng 1 GB dự phòng (`MIN_FREE_BYTES`), cần trống khoảng 16 GB cho trường hợp lớn nhất. Nếu đĩa ít hơn, trần bung tự giảm theo chỗ còn trống (`gateway/src/proposals/service.ts:464-469`).
6. Hàng chờ chung 5 GB là một giới hạn riêng và giữ nguyên. Một đề xuất 3 GB chỉ để lại 2 GB cho mọi người khác, nên không thể có hai đề xuất 3 GB cùng chờ. Sau khi kiểm tra, zip được tính theo dung lượng đã bung, nên hàng chờ có thể vượt 5 GB và chặn đề xuất mới (`gateway/src/proposals/service.ts:281`, `:430`). Xem Q1.
7. Smallest version that delivers the value: đổi mặc định, thêm test, cập nhật `gateway/README.md`, `docs/operations.md`, `deploy/.env.example`, ADR 0008 và `CHANGELOG.md`.
8. Assumed: máy chủ của bạn không đặt sẵn `MAX_UPLOAD_BYTES`. Nếu có, giá trị đó vẫn thắng.
9. Done when: test cho thấy tất cả các điểm sau.
   - Với cả người dùng thường và admin, API giới hạn trả `3000000000`.
   - Khai báo các tệp có tổng đúng mức đó trả `201`. Thêm 1 byte trả `413 too_large`, dù từng tệp vẫn dưới 3 GB.
   - Gửi phần cuối ở offset trên 2 GiB trả `received: 3000000000, complete: true`.
   - Khi đặt `MAX_UPLOAD_BYTES` khác, cả API giới hạn và bước tạo đề xuất theo giá trị đó.
   - PWA hiện "3 GB" và chặn lựa chọn lớn hơn.

### Questions

**Q1** (blindspot) Một zip lớn có thể chiếm hết hàng chờ chung 5 GB và chặn mọi người khác tải lên cho tới khi admin duyệt hoặc từ chối. Bạn có chấp nhận không?
   - a) Giữ 5 GB như bạn yêu cầu và ghi rõ hệ quả trong tài liệu
   - b) Nâng mặc định MAX_PENDING_BYTES lên 15 GB, đủ cho một zip 3 GB bung hết cỡ
   - c) Giữ 5 GB và từ chối zip khi bản bung không còn vừa hàng chờ
   - Default: Giữ 5 GB như bạn yêu cầu và ghi rõ hệ quả trong tài liệu
   - Changes: Cách đầu chỉ thêm tài liệu và test. Cách hai đổi thêm một mặc định và cần nhiều đĩa hơn. Cách ba thêm một bước kiểm tra khi nộp, khiến zip bung ra hơn 5 GB luôn bị từ chối.
   - Found: Lúc tạo, hàng chờ tính theo dung lượng zip (gateway/src/proposals/service.ts:281). Sau khi kiểm tra, nó tính theo dung lượng đã bung (service.ts:430) và không so lại với 5 GB. Zip 3 GB có thể bung tới 12 GB. Với mức 500 MB cũ, một zip chỉ bung tối đa 2 GB nên một mình không làm đầy hàng chờ.

**Q2** (blindspot) Với zip rất lớn, bước kiểm tra có thể lâu hơn thời gian Cloudflare chờ. Khi đó màn hình báo lỗi dù máy chủ vẫn làm tiếp và có thể xong. Có xử lý luôn trong việc này không?
   - a) Chỉ ghi vào tài liệu: từ điển lớn nên tải tệp riêng thay vì zip; nếu báo lỗi thì xem lại trạng thái sau vài phút
   - b) Sửa luôn: PWA tiếp tục hỏi máy chủ cho tới khi kiểm tra xong
   - Default: Chỉ ghi vào tài liệu: từ điển lớn nên tải tệp riêng thay vì zip; nếu báo lỗi thì xem lại trạng thái sau vài phút
   - Changes: Cách đầu giữ thay đổi nhỏ. Nếu gặp lỗi này, admin phải duyệt thêm một bước ở Admin → Proposals. Cách hai thêm logic và test cho cả hai màn hình tải lên.
   - Found: Bung zip và tính SHA-256 chạy trong một yêu cầu submit duy nhất (gateway/src/proposals/service.ts:398-474). PWA chỉ gửi submit một lần rồi báo lỗi nếu hỏng (pwa/src/views/AdminUpload.tsx:112-120, pwa/src/views/Proposals.tsx:68). Cấu hình mẫu dùng Cloudflare Tunnel (deploy/.env.example:10). Giới hạn chờ khoảng 100 giây của Cloudflare là giả định, chưa kiểm tra được. Tải riêng các tệp .mdx/.mdd ít bị ảnh hưởng vì mã băm thường được tính trong lúc tải.

### Approaches

**A1: Đổi mặc định dùng chung thành 3GB, thêm test và cập nhật tài liệu**
   - Effort: Nhỏ: một giá trị cấu hình, vài test, năm file tài liệu; risk: Thấp về mã. Khi vận hành, cần nhiều đĩa hơn và hàng chờ dễ đầy hơn
   - Reuse: Dùng lại toàn bộ luồng tải lên, kiểm tra zip và hạn mức hiện có
   - Trade-off: Người dùng thường cũng được 3 GB, nên một người có thể chiếm phần lớn hàng chờ 5 GB

### Shapers

Briefs by claude-sub and codex-sub, merged by claude-sub.

- **Zip bung ra làm đầy hàng chờ 5 GB**: claude-sub: Hỏi chủ dự án, vì zip 3 GB có thể bung tới 12 GB và chặn mọi người khác (gateway/src/proposals/service.ts:430).; codex-sub: Nêu cùng sự việc trong phần tiền đề nhưng không hỏi, và để việc đổi hạn mức hàng chờ ngoài phạm vi (gateway/src/proposals/service.ts:276, :430).. Owner decides in Q1.
- **Bước kiểm tra zip lớn có thể quá thời gian chờ của Cloudflare**: claude-sub: Coi là rủi ro cần hỏi, vì việc bung và băm chạy trong một yêu cầu submit duy nhất (gateway/src/proposals/service.ts:398-474) và PWA báo lỗi nếu yêu cầu đó hỏng (pwa/src/views/AdminUpload.tsx:112-120).; codex-sub: Không nhắc tới rủi ro này và không có câu hỏi nào. Chỉ xác nhận phần gửi 32 MiB và offset chạy được với 3 GB (gateway/src/proposals/service.ts:343).. Owner decides in Q2.
- **Cách cập nhật ADR 0008**: claude-sub: Thêm một mục có ngày ở cuối, không sửa phần lịch sử.; codex-sub: Sửa dòng 11 để nói rõ 500 MB là mặc định tại thời điểm ra quyết định (docs/adr/0008-dictionary-proposals.md:11).. Decided: Thêm một mục có ngày. File này đã làm đúng như vậy cho lần thay đổi trước (docs/adr/0008-dictionary-proposals.md:82), và mục mới sẽ nói rõ 500 MB là mức cũ.
- **Có cập nhật CHANGELOG.md hay không**: claude-sub: Đưa CHANGELOG.md vào danh sách file cần cập nhật.; codex-sub: Chỉ liệt kê gateway/README.md, docs/operations.md, deploy/.env.example và ADR 0008.. Decided: Có cập nhật. CHANGELOG.md:3 nói mọi thay đổi đáng chú ý đều được ghi ở đó, và mặc định mới ảnh hưởng tới người vận hành.
- **Kiểm tra phía PWA**: claude-sub: Điều kiện hoàn thành gồm cả việc PWA hiện "3 GB" và chặn tệp lớn hơn.; codex-sub: Điều kiện hoàn thành chỉ nằm ở API, vì PWA lấy số từ gateway (pwa/src/views/DictFiles.tsx:36).. Decided: Giữ cả hai. Mã PWA không phải đổi, nhưng test hiện chỉ dùng mức 500 MB hoặc vài byte (pwa/src/views/Proposals.test.tsx:49), nên thêm mức 3 GB là rẻ và khớp yêu cầu kiểm tra qua luồng dùng chung.

### Out of scope

- Giới hạn riêng cho admin.
- Đổi kích thước phần gửi, tỷ lệ nén tối đa, hệ số 4×, số tệp, số đề xuất mỗi người hay hạn 24 giờ.
- Quyền phê duyệt và cách wuDict lập chỉ mục, kể cả bộ nhớ và tốc độ.
- Tải lên 3 GB thật qua mạng trong test tự động.
- Phát hành và triển khai lên máy chủ.

### Decisions

- D1 [owner_default] (Một zip lớn có thể chiếm hết hàng chờ chung 5 GB và chặn mọi người khác tải lên cho tới khi admin duyệt hoặc từ chối. Bạn có chấp nhận không?): Giữ 5 GB như bạn yêu cầu và ghi rõ hệ quả trong tài liệu
- D2 [owner_default] (Với zip rất lớn, bước kiểm tra có thể lâu hơn thời gian Cloudflare chờ. Khi đó màn hình báo lỗi dù máy chủ vẫn làm tiếp và có thể xong. Có xử lý luôn trong việc này không?): Chỉ ghi vào tài liệu: từ điển lớn nên tải tệp riêng thay vì zip; nếu báo lỗi thì xem lại trạng thái sau vài phút

### Left to the planner

- Test nhận và từ chối chỉ cần khai báo kích thước khi tạo đề xuất, không gửi 3 GB dữ liệu. `gateway/src/proposals/routes.test.ts:65` đang đặt `1MB`, nên cần một bộ cấu hình riêng dùng mặc định. Mỗi vai trò dùng hàng chờ riêng, vì hai đề xuất 3 GB không vừa 5 GB.
- Test offset lớn: tạo tệp thưa (sparse) dài 2.999.999.999 byte, đặt `received` tương ứng trong cơ sở dữ liệu thử, rồi gửi đúng 1 byte qua PUT. Không gọi `submit`, vì bước đó đọc và băm lại cả 3 GB. Luồng nộp đầy đủ đã có test với tệp nhỏ.
- Thêm test cho trần bung 12.000.000.000 byte của `defaultZipLimits` (không ghi dữ liệu thật), và test hàng chờ 5 GB từ chối đề xuất 3 GB thứ hai với lỗi `review_queue_full`.
- Sửa chú thích ở `gateway/src/config.ts:86` và phép kiểm ở `gateway/src/config.test.ts:31`. Giữ trường hợp ghi đè `2GiB` ở dòng 65. Các ví dụ cú pháp dùng `500MB` vẫn đúng, không cần đổi.
- Phía PWA: thêm trường hợp `3e9` thành "3 GB" vào `pwa/src/lib/upload.test.ts`, và dùng giới hạn 3 GB trong test màn hình.
- ADR 0008: thêm một mục có ngày ở cuối, không sửa phần lịch sử ở dòng 11.
- `docs/operations.md`: ghi mặc định mới, dung lượng đĩa cần có, cách hàng chờ 5 GB hoạt động, hạn 24 giờ và cách ghi đè. Xem lại `docs/security-review.md:15` vì dòng này có nhắc tới giới hạn tải lên.

## Plan

## Goal

Size: small. Risk: low. One default value changes; the rest is tests and docs, with higher disk and queue use as the operational cost.
Commit: feat(gateway): raise the default upload limit to 3 GB

Function docs: no. Only a configuration default changes; no function signature or contract does.
App test: yes. Both upload forms show "3 GB" and accept selections that were refused before.

Regular users and admins can upload one dictionary of up to exactly 3 GB (3,000,000,000 bytes, all files of the proposal together) without server configuration. The old default of 500 MB refused dictionaries with audio or images. Both forms and the API already share one limit, so only the shared default moves. `MAX_UPLOAD_BYTES` still overrides it.

The code has no size or offset limit that blocks 3 GB:

- Chunks are at most 32 MiB, so 3 GB takes about 90 requests.
- `Upload-Offset` accepts 15 digits.
- Declared sizes go up to `Number.MAX_SAFE_INTEGER`, and SQLite stores them as `INTEGER`.
- `yauzl` reads ZIP64.
- `readHeader` reads only the start of the main file.

## Requirements

### R1: Default limit of 3 GB for every role

Without `MAX_UPLOAD_BYTES`, the gateway SHALL report an upload limit of 3000000000 bytes to regular users and admins.

#### Scenario: Limits for both roles
- GIVEN a gateway without `MAX_UPLOAD_BYTES`
- WHEN a regular user or an admin requests `GET /app-api/proposals/limits`
- THEN `maxUploadBytes` is `3000000000`

### R2: The limit applies to the total of a proposal

The gateway SHALL accept a proposal whose files total exactly the limit and MUST refuse a larger total with `413 too_large`, for both roles.

#### Scenario: Exactly 3 GB
- WHEN a user or an admin declares a 2,000,000,000-byte `.mdx` and a 1,000,000,000-byte `.mdd`
- THEN the answer is `201`

#### Scenario: One byte more
- WHEN the `.mdd` is declared with 1,000,000,001 bytes, so each file is still below 3 GB
- THEN the answer is `413` with code `too_large`

### R3: The override still wins

`MAX_UPLOAD_BYTES` SHALL set both the reported limit and the limit enforced on creation, below or above the default.

#### Scenario: Lower and higher override
- GIVEN `MAX_UPLOAD_BYTES` is `2GB` or `4GB`
- WHEN a user reads the limits, declares exactly that size, and declares one byte more
- THEN the limit matches the override, the exact size answers `201` and the larger one `413 too_large`

### R4: Chunks beyond 2 GiB are stored

The chunk upload SHALL accept offsets above 2 GiB and complete a 3 GB file.

#### Scenario: Last byte of a 3 GB file
- GIVEN a 3,000,000,000-byte file of which 2,999,999,999 bytes are stored
- WHEN the client sends one byte with `Upload-Offset: 2999999999`
- THEN the answer is `200` with `{"received":3000000000,"complete":true}` and the stored file is 3,000,000,000 bytes long

### R5: Queue and archive safeguards stay

The 5 GB pending quota and the 4× unpacked-size rule MUST stay in force. At the new default a zip may unpack to at most 12,000,000,000 bytes.

#### Scenario: Second 3 GB proposal
- GIVEN a 3 GB proposal is open on a gateway with default settings
- WHEN another user declares 3 GB
- THEN the answer is `507` with code `review_queue_full`

#### Scenario: Unpacked zip fills the queue
- GIVEN a submitted zip whose unpacked files exceed the pending quota but not the 4× rule
- WHEN another user creates a proposal
- THEN it is refused with `507 review_queue_full` until the zip proposal is rejected or withdrawn

### R6: Both upload forms show and enforce 3 GB

The Propose page and the admin upload form SHALL show the server's limit as "3 GB" and block a larger selection before sending anything.

#### Scenario: Selection within the limit
- WHEN a user opens Propose, or an admin opens *Admin → Dictionaries → Upload a dictionary*, and picks accepted files of 2.4 GB in total
- THEN the hint reads "Up to 3 GB in total." and, once the required fields are filled, the submit button is enabled

#### Scenario: Selection above the limit
- WHEN they pick accepted files of more than 3 GB in total
- THEN the page shows "These files are larger than 3 GB." and the submit button stays disabled

### R7: Operators can plan for large uploads

The docs SHALL state the new default, the override, the disk space needed, the queue effect of a large zip, the time limits, and what to do when a large zip check times out.

#### Scenario: Reading the operations guide
- WHEN an operator reads "Adding dictionaries" in `docs/operations.md`
- THEN every point above is there and no current doc still names 500 MB as the default

## Decisions

### D3: Test large sizes with declared sizes and a sparse file
Instead of: sending 3 GB through the test suite.
Because: creation checks only declared sizes. A sparse file exercises the real offset and `fs` write path in milliseconds. Submitting it would hash 3 GB, and small-file tests already cover submit.

### D4: Document the existing per-chunk time limit
Instead of: raising Node's `requestTimeout` or shrinking chunks.
Because: the brief keeps chunking unchanged, and the limit does not depend on dictionary size.

## Files to change

- `gateway/src/config.ts`: `defaults.MAX_UPLOAD_BYTES` becomes `"3GB"`; the comment on `maxUploadBytes` says `default 3GB`.
- `gateway/src/config.test.ts`: the default expectation becomes `3e9`.
- `gateway/src/proposals/routes.test.ts`: tests for R1–R5.
- `gateway/src/proposals/zip.test.ts`: the 12,000,000,000-byte ceiling.
- `pwa/src/lib/upload.test.ts`: `formatBytes` case `[3e9, "3 GB"]`.
- `pwa/src/views/Proposals.test.tsx`: shared `limits` at `3e9` and a 3 GB selection test.
- `pwa/src/views/AdminUpload.test.tsx`: a 3 GB selection test.
- `gateway/README.md`: the `MAX_UPLOAD_BYTES` and `MAX_PENDING_BYTES` rows.
- `docs/operations.md`: new default and a "Large uploads" subsection.
- `deploy/.env.example`: the commented default.
- `docs/adr/0008-dictionary-proposals.md`: a dated section at the end.
- `CHANGELOG.md`: an entry under Unreleased → Changed.
- Reuse: `gateway/src/test/harness.ts` `harness({ dataDir })` uses the real defaults when `env` is omitted and reports 100 GB free.
- Reuse: `gateway/src/test/zip.ts` `makeZip` and `makeMdx` for the queue test.
- Do not change: `gateway/src/proposals/service.ts` and `gateway/src/proposals/zip.ts` (limits, chunking and the 4× rule already work from the configured value).
- Do not change: `gateway/src/config.test.ts` override case `2GiB` and the `500MB` syntax examples (still valid).
- Do not change: `docs/security-review.md` (line 15 names `MAX_UPLOAD_BYTES` without a value) and `docs/PLAN.md` (`500MB` there is a syntax example).

## Tasks

### T1: Change the default

Update the expectation in `config.test.ts` first, then the value and comment in `config.ts`.

Verify: `npm test -w @pxdict/gateway -- src/config.test.ts` passes.
Requirements: R1, R3

### T2: Cover the shared upload flow in the gateway

In `routes.test.ts`, add a `describe("default upload limit")` with its own temp `dataDir` (removed in `afterEach`) and a harness without `env`. Add a small helper that posts declared `{ name, size }` files without data; the existing `create` needs real buffers.

- For each role (`user`, `admin`), on a fresh harness: check the limits, then the total of 3,000,000,001 (`413`), then exactly 3,000,000,000 (`201`), using the two-file sizes of R2.
- After one 3 GB proposal, a second user's 3 GB declaration answers `507 review_queue_full`.
- For overrides `2GB` and `4GB`, run the R3 scenario with a single `.mdx`.
- For R4, declare one 3,000,000,000-byte `a.mdx`. Create `tmp/proposals/<id>/upload/a.mdx` under `dataDir` as a sparse file with `fs.truncateSync` to 2,999,999,999 bytes. Set `received` on its `proposalFiles` row (import the table from `../db/schema`) and send one byte with `put`. Check the response and `fs.statSync().size`. Do not call submit.

In the existing `proposer` block (1 MB limit, 3 MB queue), add the queue test. Submit a zip with `makeMdx` data and three deflated 1,000,000-byte `.css` entries; each entry stays below the 1 MiB ratio floor. Expect `pending` with `totalBytes` above 3,000,000. A second user's one-byte `.mdx` then answers `507 review_queue_full`, and `201` after the first user withdraws.

In `zip.test.ts`, assert `defaultZipLimits(3e9).maxTotalBytes` is `12_000_000_000`.

Verify: `npm test -w @pxdict/gateway -- src/proposals` passes.
Requirements: R1, R2, R3, R4, R5

### T3: Cover both forms in the PWA

Add the `formatBytes` case. In both view tests, build files whose `size` is overridden with `Object.defineProperty(file, "size", { value })`; do not allocate the data.

- Propose: set the shared `limits.maxUploadBytes` to `3e9` and expect "Up to 3 GB in total." With a title filled in, files totalling exactly 3,000,000,000 bytes enable the button. One byte more shows "These files are larger than 3 GB." and disables it.
- Admin: override the limits response with `maxUploadBytes: 3e9`. Files totalling 2,400,000,000 bytes show "2.4 GB" and enable *Upload and add*. Files totalling 3,000,000,001 bytes show the error, disable the button and send no creation request.

Verify: `npm test -w @pxdict/pwa -- src/lib/upload.test.ts src/views/Proposals.test.tsx src/views/AdminUpload.test.tsx` passes.
Requirements: R6

### T4: Update the docs

- `gateway/README.md`: default `3GB`; a zip may unpack to at most 4× the limit (12 GB by default). In the `MAX_PENDING_BYTES` row, say that a checked zip counts at its unpacked size and that the quota is checked when a proposal is created.
- `deploy/.env.example`: `# MAX_UPLOAD_BYTES=3GB`.
- `docs/operations.md`: "3 GB by default" in the admin upload item, and a `### Large uploads` subsection at the end of "Adding dictionaries", before "Indexing off-box". Link to it from the "Uploads" paragraph of the Cloudflare section. The subsection states:
  - The limit covers all files of a proposal, for users and admins. Set `MAX_UPLOAD_BYTES` in `.env` and recreate the container to change it.
  - Disk: a 3 GB zip and its unpacked files (up to 12 GB) exist together during the check. With the 1 GB `MIN_FREE_BYTES` reserve, the worst case needs about 16 GB free before the upload. With less space the unpack ceiling drops to what is free. Indexing needs more space afterwards.
  - Queue: `MAX_PENDING_BYTES` stays 5 GB for everyone, so two 3 GB proposals cannot wait together. A checked zip counts at its unpacked size, can push the queue past 5 GB, and then blocks new proposals until an admin approves or rejects it or the proposer withdraws it.
  - Time: an unfinished upload is removed 24 hours after it was created, not after its last chunk. Each 32 MiB chunk must arrive within Node's default 5-minute request limit, so plan for a steady 1 Mbit/s or more. On a slower link the upload stops; *Propose → Continue the upload* resumes from the stored bytes.
  - Zip checks: unpacking and hashing run in one request. A proxy such as Cloudflare may give up first and the page shows an error while the server continues. Prefer separate `.mdx`/`.mdd` files for large dictionaries. After such an error, wait a few minutes and reload *Propose*: a finished check shows the proposal as waiting for review, and an admin adds it under *Admin → Proposals*. A refused archive disappears from the list.
- `docs/adr/0008-dictionary-proposals.md`: append `## 2027-01-02 — Default upload limit of 3 GB`. Say that it replaces the 500 MB default named in Context, that one limit serves users and admins, that chunking, the 4× rule and the 5 GB queue stay, and that the queue and proxy-timeout effects are accepted and documented. Leave earlier sections unchanged.
- `CHANGELOG.md`: under Unreleased → Changed, name the new default, the unchanged override and the larger disk need, and point to operations.md, Large uploads.

Verify: `grep -rnE "500 ?MB" gateway/README.md docs/operations.md deploy/.env.example` prints nothing, and `grep -n "Large uploads" docs/operations.md CHANGELOG.md` finds both files.
Requirements: R7

### T5: Run the full checks

Verify: `npm run typecheck && npm run lint && npm test && npm run build` exits 0.
Requirements: R1, R2, R3, R4, R5, R6

## Review focus

- Two files that are each below 3 GB but total one byte more are refused (T2).
- An offset above 2^31 is written at the right position, without truncating or restarting the file (T2).
- The large-size tests use the real default, not an `env` override (T2).
- An admin gets the same limit as a regular user, not a separate one (T2).
- A selection of exactly 3,000,000,000 bytes is allowed in the form (T3).

## Risks

- One user can take 3 GB of the shared 5 GB queue, and one large zip can block new proposals until it is reviewed. The owner accepted this (D1).
- Small servers need more free disk. `MIN_FREE_BYTES` still refuses uploads that would use the reserve, and operators can lower `MAX_UPLOAD_BYTES`.
- A large zip check may outlast the proxy's timeout. This is documented, not fixed (D2).
- The sparse-file test needs a temp folder on a file system with sparse files and sizes above 2 GiB, which the usual Linux ones support.

## Out of scope

- A separate admin limit.
- Changes to chunk size, compression ratio, the 4× factor, file count, proposals per user, the 24-hour cleanup or the request timeout.
- Polling after a timed-out check.
- Sending a real 3 GB upload in automated tests.
- Release and deployment.

## Uncertainties

- Assumption: the owner's servers do not set `MAX_UPLOAD_BYTES`; a value there still wins.
- Assumption: Node's default `requestTimeout` of 300 seconds applies to each chunk. `gateway/src/main.ts` passes no server options and `@hono/node-server` adds none. This makes about 0.9 Mbit/s the practical minimum, not the 0.3 Mbit/s in the brief. It was read from the code, not measured.
- Assumption: Cloudflare stops waiting for a long request after about 100 seconds. This is unverified, so the docs name no number.
- Deferred: making the PWA wait for a long check (D2).

## Agents

| role | profile(s) | model | effort | source | reason |
|---|---|---|---|---|---|
| app_tester | claude-sub | fast | low | default/default |  |
| consistency_checker | claude-sub > codex-sub | fast | low | default/default |  |
| doc_reviewer | claude-sub > codex-sub | fast | low | default/default |  |
| implementer | codex-sub > claude-sub | fast | medium | planner/planner | One-value change, but the sparse-file, queue and oversized-File tests need some care. |
| planner | claude-sub > codex-sub | strong | medium | default/default |  |
| reviewer | claude-sub > codex-sub | strong | medium | planner/planner | Default tier is enough: small diff whose main risk is tests that miss the real default, or inaccurate docs. |
| shaper | claude-sub > codex-sub | strong | high | default/default |  |
