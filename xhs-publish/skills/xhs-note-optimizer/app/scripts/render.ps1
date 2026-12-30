param(
  [Parameter(Mandatory = $true)][string]$SpecPath
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function HexColor([string]$hex) {
  $h = $hex.TrimStart('#')
  if ($h.Length -eq 6) {
    return [System.Drawing.Color]::FromArgb(255,
      [Convert]::ToInt32($h.Substring(0, 2), 16),
      [Convert]::ToInt32($h.Substring(2, 2), 16),
      [Convert]::ToInt32($h.Substring(4, 2), 16))
  }
  return [System.Drawing.Color]::Black
}

function HexColorA([string]$hex, [int]$alpha) {
  $c = HexColor $hex
  return [System.Drawing.Color]::FromArgb($alpha, $c.R, $c.G, $c.B)
}

# ---------- fonts ----------
$installed = (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }
function PickFont([string[]]$candidates) {
  foreach ($c in $candidates) {
    if ($installed -contains $c) { return $c }
  }
  return 'Arial'
}
$FONT_MAIN = PickFont @('Microsoft YaHei UI', 'Microsoft YaHei', 'SimHei', 'SimSun')
$FONT_LATIN = PickFont @('Segoe UI', 'Arial')

$generic = [System.Drawing.StringFormat]::GenericTypographic
$generic.FormatFlags = $generic.FormatFlags -bor [System.Drawing.StringFormatFlags]::MeasureTrailingSpaces

function Measure-W([System.Drawing.Graphics]$g, [string]$text, [System.Drawing.Font]$font) {
  if ([string]::IsNullOrEmpty($text)) { return 0.0 }
  return [double]$g.MeasureString($text, $font, 10000, $generic).Width
}

function Wrap-Lines([System.Drawing.Graphics]$g, [string]$text, [System.Drawing.Font]$font, [double]$maxWidth) {
  $result = New-Object System.Collections.ArrayList
  foreach ($para in ($text -split "`n")) {
    if ([string]::IsNullOrWhiteSpace($para)) {
      [void]$result.Add('')
      continue
    }
    $cur = ''
    foreach ($ch in $para.ToCharArray()) {
      $tryText = $cur + $ch
      if ($cur.Length -gt 0 -and (Measure-W $g $tryText $font) -gt $maxWidth) {
        [void]$result.Add($cur)
        $cur = [string]$ch
      }
      else {
        $cur = $tryText
      }
    }
    if ($cur.Length -gt 0) { [void]$result.Add($cur) }
  }
  return $result
}

# fit text into a box, returns hashtable with font + lines
function Fit-Text([System.Drawing.Graphics]$g, [string]$text, [double]$maxWidth, [double]$maxHeight,
  [int]$maxSize, [int]$minSize, [double]$lineFactor, [System.Drawing.FontStyle]$style) {
  $size = $maxSize
  while ($size -ge $minSize) {
    $font = New-Object System.Drawing.Font($FONT_MAIN, $size, $style, [System.Drawing.GraphicsUnit]::Pixel)
    $lines = Wrap-Lines $g $text $font $maxWidth
    $lh = $size * $lineFactor
    $total = [Math]::Max(1, $lines.Count) * $lh
    if ($total -le $maxHeight) {
      return @{ font = $font; lines = $lines; lineHeight = $lh; size = $size }
    }
    $font.Dispose()
    $size -= 4
  }
  $font = New-Object System.Drawing.Font($FONT_MAIN, $minSize, $style, [System.Drawing.GraphicsUnit]::Pixel)
  $lines = Wrap-Lines $g $text $font $maxWidth
  return @{ font = $font; lines = $lines; lineHeight = $minSize * $lineFactor; size = $minSize }
}

function Draw-Lines([System.Drawing.Graphics]$g, $fitted, [double]$x, [double]$y, [System.Drawing.Brush]$brush) {
  $cy = $y
  foreach ($line in $fitted.lines) {
    if ($line -ne '') {
      $g.DrawString($line, $fitted.font, $brush, [single]$x, [single]$cy, $generic)
    }
    $cy += $fitted.lineHeight
  }
  return $cy
}

function New-RoundedPath([double]$x, [double]$y, [double]$w, [double]$h, [double]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# ---------- load spec ----------
$spec = Get-Content -Path $SpecPath -Raw -Encoding UTF8 | ConvertFrom-Json

$W = [int]$spec.width
$H = [int]$spec.height
$th = $spec.theme

$bmp = New-Object System.Drawing.Bitmap($W, $H)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

$full = New-Object System.Drawing.Rectangle(0, 0, $W, $H)
$bg1 = HexColor $th.bg1
$bg2 = HexColor $th.bg2
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($full, $bg1, $bg2, 60.0)
$g.FillRectangle($bgBrush, $full)

# dot grid texture
$dotColor = HexColorA $th.deco 26
$dotBrush = New-Object System.Drawing.SolidBrush($dotColor)
for ($yy = 0; $yy -lt $H; $yy += 26) {
  for ($xx = 0; $xx -lt $W; $xx += 26) {
    $g.FillEllipse($dotBrush, $xx, $yy, 2, 2)
  }
}

# decorative circles
$blobBrush = New-Object System.Drawing.SolidBrush((HexColorA $th.deco 120))
if ($spec.layout -eq 'cover') {
  $g.FillEllipse($blobBrush, ($W - 300), -180, 520, 520)
  $g.FillEllipse($blobBrush, -180, ($H - 480), 360, 360)
}
elseif ($spec.layout -eq 'content') {
  $g.FillEllipse($blobBrush, ($W - 260), 700, 420, 420)
}
else {
  $g.FillEllipse($blobBrush, -200, -180, 600, 600)
}

# inner frame
$framePen = New-Object System.Drawing.Pen((HexColorA $th.deco 200), 2)
$framePath = New-RoundedPath 34 34 ($W - 68) ($H - 68) 28
$g.DrawPath($framePen, $framePath)

$inkBrush = New-Object System.Drawing.SolidBrush((HexColor $th.ink))
$subBrush = New-Object System.Drawing.SolidBrush((HexColor $th.sub))
$accentBrush = New-Object System.Drawing.SolidBrush((HexColor $th.accent))
$chipBrush = New-Object System.Drawing.SolidBrush((HexColor $th.chip))

$padX = 92
$contentW = $W - $padX * 2

function Draw-Eyebrow([System.Drawing.Graphics]$g, [string]$text) {
  $font = New-Object System.Drawing.Font($FONT_MAIN, 24, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $tw = Measure-W $g $text $font
  $bw = $tw + 56
  $bh = 58
  $path = New-RoundedPath $padX 108 $bw $bh 29
  $g.FillPath($chipBrush, $path)
  $g.DrawString($text, $font, $subBrush, [single]($padX + 28), [single](108 + 17), $generic)
  $path.Dispose()
  $font.Dispose()
  return 108 + $bh
}

function Draw-Foot([System.Drawing.Graphics]$g, [string]$left, [string]$right) {
  $pen = New-Object System.Drawing.Pen((HexColorA $th.deco 200), 2)
  $g.DrawLine($pen, $padX, ($H - 138), ($W - $padX), ($H - 138))
  $font = New-Object System.Drawing.Font($FONT_MAIN, 24, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $g.DrawString($left, $font, $subBrush, [single]$padX, [single]($H - 108), $generic)
  $rw = Measure-W $g $right $font
  $g.DrawString($right, $font, $subBrush, [single](($W - $padX) - $rw), [single]($H - 108), $generic)
  $g.FillEllipse($accentBrush, ($padX + 6), ($H - 124), 10, 10)
  $pen.Dispose()
  $font.Dispose()
}

if ($spec.layout -eq 'cover') {
  [void](Draw-Eyebrow $g $spec.eyebrow)

  # accent bar
  $barPath = New-RoundedPath $padX 290 120 12 6
  $g.FillPath($accentBrush, $barPath)
  $barPath.Dispose()

  $fitFw = Fit-Text $g $spec.foreword $contentW 700 110 46 1.15 ([System.Drawing.FontStyle]::Bold)
  $fitTitle = Fit-Text $g $spec.title $contentW 220 34 22 1.5 ([System.Drawing.FontStyle]::Regular)

  $fwH = $fitFw.lines.Count * $fitFw.lineHeight
  $tiH = $fitTitle.lines.Count * $fitTitle.lineHeight
  $gap = 64
  $areaTop = 330
  $areaH = 1210 - $areaTop
  $totalH = $fwH + $gap + $tiH
  $startY = $areaTop + [Math]::Max(0, ($areaH - $totalH) / 2)

  [void](Draw-Lines $g $fitFw $padX $startY $inkBrush)
  [void](Draw-Lines $g $fitTitle $padX ($startY + $fwH + $gap) $subBrush)

  Draw-Foot $g $spec.footLeft $spec.footRight
}
elseif ($spec.layout -eq 'content') {
  $numFont = New-Object System.Drawing.Font($FONT_LATIN, 118, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $g.DrawString($spec.index, $numFont, (New-Object System.Drawing.SolidBrush((HexColorA $th.accent 210))), [single]$padX, [single]120, $generic)
  $numFont.Dispose()

  $kickFont = New-Object System.Drawing.Font($FONT_MAIN, 26, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $kw = Measure-W $g $spec.kicker $kickFont
  $g.DrawString($spec.kicker, $kickFont, $subBrush, [single](($W - $padX) - $kw), [single]160, $generic)
  $kickFont.Dispose()

  $linePen = New-Object System.Drawing.Pen((HexColorA $th.deco 160), 2)
  $g.DrawLine($linePen, $padX, 300, ($W - $padX), 300)
  $linePen.Dispose()

  $fitBody = Fit-Text $g $spec.text $contentW 780 56 28 1.62 ([System.Drawing.FontStyle]::Bold)
  $blockH = $fitBody.lines.Count * $fitBody.lineHeight
  $startY = 340 + [Math]::Max(0, (780 - $blockH) / 2)
  [void](Draw-Lines $g $fitBody $padX $startY $inkBrush)

  Draw-Foot $g $spec.footLeft $spec.footRight
}
else {
  # end page
  [void](Draw-Eyebrow $g $spec.eyebrow)

  $fitBig = Fit-Text $g $spec.headline $contentW 300 88 52 1.24 ([System.Drawing.FontStyle]::Bold)
  [void](Draw-Lines $g $fitBig $padX 360 $inkBrush)

  $fitSub = Fit-Text $g $spec.subline $contentW 200 34 24 1.6 ([System.Drawing.FontStyle]::Regular)
  [void](Draw-Lines $g $fitSub $padX 700 $subBrush)

  # tags
  $tagFont = New-Object System.Drawing.Font($FONT_MAIN, 28, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $tx = $padX
  $ty = 980
  foreach ($tag in $spec.tags) {
    $label = '#' + $tag
    $tw = Measure-W $g $label $tagFont
    $bw = $tw + 48
    $bh = 62
    if (($tx + $bw) -gt ($W - $padX)) { $tx = $padX; $ty += 78 }
    if ($ty -gt ($H - 240)) { break }
    $p = New-RoundedPath $tx $ty $bw $bh 31
    $g.FillPath($chipBrush, $p)
    $g.DrawString($label, $tagFont, $inkBrush, [single]($tx + 24), [single]($ty + 16), $generic)
    $p.Dispose()
    $tx += $bw + 16
  }
  $tagFont.Dispose()

  Draw-Foot $g $spec.footLeft $spec.footRight
}

$outPath = $spec.output
$dirOut = Split-Path -Parent $outPath
if (-not (Test-Path $dirOut)) { New-Item -ItemType Directory -Path $dirOut -Force | Out-Null }
$bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose()
$bmp.Dispose()
$bgBrush.Dispose()

Write-Output ("OK " + $outPath)
