<?php

namespace App\Support;

/** Adds the Noon activity kit (draw / write / colour, print, hand in a finished copy) to an HTML activity. */
class ActivityKit
{
    public const MODES = ['student', 'review', 'view'];

    public static function withKit(string $html, string $mode): string
    {
        $mode = in_array($mode, self::MODES, true) ? $mode : 'view';
        $html = preg_replace('#<script id="noon-kit-js">.*?</script>#s', '', $html) ?? $html;
        $js = str_replace('__MODE__', $mode, (string) file_get_contents(resource_path('kit/activity-kit.js')));
        $tag = '<script id="noon-kit-js">'.$js.'</script>';
        if (stripos($html, '<meta name="viewport"') === false && stripos($html, '<head>') !== false) {
            $html = preg_replace('#<head>#i', '<head><meta name="viewport" content="width=device-width, initial-scale=1">', $html, 1);
        }
        if (preg_match('#</body>#i', $html)) {
            return preg_replace_callback('#</body>(?![\s\S]*</body>)#i', fn () => $tag.'</body>', $html, 1);
        }

        return $html.$tag;
    }

    /** A plain page around a photo of handwritten work, so the teacher can draw on it. */
    public static function imagePage(string $bytes, string $mime, string $title): string
    {
        $src = 'data:'.$mime.';base64,'.base64_encode($bytes);
        $t = htmlspecialchars($title, ENT_QUOTES);

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'.$t.'</title>'
            .'<style>html,body{margin:0;background:#fff}img.work{display:block;width:100%;height:auto}</style></head><body><img class="work" alt="'.$t.'" src="'.$src.'"></body></html>';
    }
}
