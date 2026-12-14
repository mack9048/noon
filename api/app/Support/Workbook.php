<?php

namespace App\Support;

/** Reads the interactive HTML workbooks (student copy + teacher review file) without running them. */
class Workbook
{
    public const MARKS = [1 => 'tick', 2 => 'star', 3 => 'excellent', 4 => 'super', 5 => 'welldone'];

    /** The saved answers inside a workbook copy: ['stamp'=>..., 'answers'=>[...]] or null. */
    public static function saved(string $html): ?array
    {
        if (! preg_match('#<script id="saved" type="application/json">([^<]*)</script>#', $html, $m) || trim($m[1]) === '') {
            return null;
        }
        $j = json_decode($m[1], true);

        return is_array($j) && is_array($j['answers'] ?? null) ? $j : null;
    }

    /** A teacher review file: it has the review bar and carries the clean student workbook inside. */
    public static function isReviewFile(string $html): bool
    {
        return str_contains($html, 'id=returnFile') && self::cleanCopy($html) !== null;
    }

    /** The student workbook hidden inside a review file (what students open). */
    public static function cleanCopy(string $html): ?string
    {
        if (! preg_match("#const clean=\s*new TextDecoder\(\)\.decode\(Uint8Array\.from\(atob\('([A-Za-z0-9+/=]+)'#", $html, $m)) {
            return null;
        }
        $out = base64_decode($m[1], true);

        return $out !== false && str_contains($out, '<html') ? $out : null;
    }

    /** How many answers are filled in (ignores the child's name and teacher marks). */
    public static function answerCount(array $saved): int
    {
        $n = 0;
        foreach ($saved['answers'] as $k => $v) {
            if ($k === 'name' || str_starts_with((string) $k, '_')) {
                continue;
            }
            if ((is_array($v) && isset($v['text']) && trim((string) $v['text']) !== '') || (is_array($v) && array_is_list($v) && count($v) > 0)) {
                $n++;
            }
        }

        return $n;
    }

    /** Teacher marks inside a reviewed copy: ['balloon0' => 'star', ...]. */
    public static function marks(array $saved): array
    {
        $out = [];
        foreach (($saved['answers']['_marks'] ?? []) as $id => $m) {
            $k = self::MARKS[(int) ($m['mark'] ?? 0)] ?? null;
            if ($k) {
                $out[(string) $id] = $k;
            }
        }

        return $out;
    }

    public static function studentName(array $saved): string
    {
        return mb_substr((string) ($saved['answers']['name'] ?? ''), 0, 80);
    }

    /** Add the Noon bridge to a page (the page then hands its saved copy to the app instead of downloading). */
    public static function withBridge(string $html, string $mode): string
    {
        $html = preg_replace('#<script id="noon-bridge">.*?</script>#s', '', $html) ?? $html;
        $js = <<<'JS'
(function(){var MODE='__MODE__',P=function(m){m.noon=1;parent.postMessage(m,'*')},orig=HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click=function(){var a=this;if(a.download&&/^blob:/.test(a.href)){fetch(a.href).then(function(r){return r.text()}).then(function(h){P({type:MODE==='review'?'reviewed':'save',name:a.download,html:h})});return}return orig.apply(a,arguments)};
function status(t){var s=document.querySelector('#status')||document.querySelector('#info');if(s)s.textContent=t}
addEventListener('message',function(e){var d=e.data||{};if(!d.noon)return;
if(d.type==='saved')status(d.ok?'Sent to your teacher ✓':'Could not send. Try again.');
if(d.type==='load'){try{var f=document.querySelector('#loadFile'),dt=new DataTransfer();dt.items.add(new File([d.html],d.name||'work.html',{type:'text/html'}));f.files=dt.files;f.dispatchEvent(new Event('change'))}catch(x){status('Could not open the student file.')}}
if(d.type==='reviewed-ok')status('Review saved ✓')});
function boot(){if(MODE==='student'){var b=document.querySelector('#export');if(b)b.textContent='Send to teacher'}P({type:'ready'})}
if(document.readyState==='complete')boot();else addEventListener('load',boot)})();
JS;
        $tag = '<script id="noon-bridge">'.str_replace('__MODE__', $mode, $js).'</script>';
        $pos = strripos($html, '</html>');

        return $pos === false ? $html.$tag : substr($html, 0, $pos).$tag.substr($html, $pos);
    }
}
