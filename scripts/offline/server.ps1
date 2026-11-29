# Máy chủ web nhỏ để chạy "In bảng chức danh" trên máy không có Internet.
# Chỉ phục vụ thư mục "app" ngay cạnh file này, chỉ cho chính máy này truy cập (localhost), không gửi dữ liệu đi đâu.
# Đóng cửa sổ này là tắt máy chủ.
# Thông báo trong cửa sổ đen cố ý viết không dấu: cửa sổ cmd mặc định không hiện chắc chắn tiếng Việt có dấu.

$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot 'app'
if (-not (Test-Path (Join-Path $root 'index.html'))) {
    Write-Host 'Khong thay thu muc "app" canh file nay. Hay giai nen TOAN BO file zip roi chay lai.' -ForegroundColor Red
    exit 2
}
$rootFull = [IO.Path]::GetFullPath($root).TrimEnd('\') + '\'

$types = @{
    '.html' = 'text/html; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'
    '.json' = 'application/json'
    '.webmanifest' = 'application/manifest+json'
    '.svg' = 'image/svg+xml'
    '.png' = 'image/png'
    '.ico' = 'image/x-icon'
    '.woff2' = 'font/woff2'
    '.woff' = 'font/woff'
}

# Cổng cố định để trình duyệt nhớ cài đặt (mỗi cổng là một "địa chỉ" riêng); chỉ khi bận mới dùng cổng kế tiếp.
$listener = $null
$port = 0
foreach ($p in 8731..8740) {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$p/")
    try {
        $l.Start()
        $listener = $l
        $port = $p
        break
    } catch {
        $l.Close()
    }
}
if (-not $listener) {
    Write-Host 'Khong mo duoc cong nao tu 8731 den 8740 (co the bi chan). Xem muc "Neu khong chay duoc" trong HUONG-DAN-CAI-DAT.txt.' -ForegroundColor Red
    exit 3
}

$url = "http://localhost:$port/"
Write-Host ''
Write-Host '  In bang chuc danh dang chay.' -ForegroundColor Green
Write-Host "  Dia chi: $url"
if ($port -ne 8731) {
    Write-Host '  Luu y: cong 8731 dang ban nen dung cong khac. Cai dat da luu o cong 8731 se khong hien o day.' -ForegroundColor Yellow
}
Write-Host '  Giu cua so nay mo trong luc dung app. Dong cua so nay de tat.'
Write-Host ''
# BCD_NO_BROWSER: chỉ dùng khi kiểm tra tự động, để máy chủ không mở trình duyệt
if (-not $env:BCD_NO_BROWSER) { Start-Process $url }

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
        $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
        if ($path -eq '/') { $path = '/index.html' }
        $full = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/').Replace('/', '\')))
        $name = [IO.Path]::GetFileName($full)
        # chỉ file nằm trong "app"; file _headers là cấu hình cho Cloudflare, không phục vụ
        if (-not $full.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase) -or $name -eq '_headers' -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
            $ctx.Response.StatusCode = 404
        } else {
            $bytes = [IO.File]::ReadAllBytes($full)
            $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
            $type = $types[$ext]
            if (-not $type) { $type = 'application/octet-stream' }
            $ctx.Response.ContentType = $type
            # trang, service worker và manifest luôn kiểm tra lại; file trong /assets có mã băm trong tên nên giữ lâu
            if ($path.StartsWith('/assets/')) {
                $ctx.Response.Headers.Add('Cache-Control', 'public, max-age=31536000, immutable')
            } else {
                $ctx.Response.Headers.Add('Cache-Control', 'no-cache')
            }
            $ctx.Response.ContentLength64 = $bytes.Length
            if ($ctx.Request.HttpMethod -ne 'HEAD') {
                $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
            }
        }
    } catch {
        # trình duyệt đóng kết nối giữa chừng: bỏ qua, phục vụ tiếp
    } finally {
        try { $ctx.Response.Close() } catch { }
    }
}
