import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { query } from '../../../config/db.js';
import { ai, orgName, ownerUserId } from '../helpers.js';

/**
 * AI Video Editor: turns raw footage into a 9:16 Reel — crops/scales to
 * 1080x1920, burns in English captions (transcribed from Tamil/Tanglish
 * speech), adds a 3-second branded end card, and puts it on the content
 * calendar so the content agent publishes it.
 */

const run = (cmd, args, opts = {}) =>
  new Promise((resolve, reject) =>
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, windowsHide: true, timeout: 15 * 60e3, ...opts }, (err, stdout, stderr) =>
      err ? reject(new Error(`${cmd} failed: ${String(stderr || err.message).slice(-600)}`)) : resolve(stdout)
    )
  );

async function probe(file) {
  const out = JSON.parse(await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]));
  return { duration: Number(out.format?.duration || 0), hasAudio: (out.streams || []).some((s) => s.codec_type === 'audio') };
}

export async function editReel(input, ctx) {
  if (!input.mediaKey) throw new Error('No video was given to edit.');
  const company = await orgName(ctx.organizationId);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hfa-reel-'));
  try {
    const { getObjectBuffer, uploadBuffer } = await import('../../storage.service.js');
    const src = path.join(dir, `in${path.extname(input.mediaKey) || '.mp4'}`);
    await fs.writeFile(src, await getObjectBuffer(input.mediaKey));
    const info = await probe(src);
    if (!info.duration) throw new Error('That file does not look like a video.');
    if (info.duration > 180) throw new Error('Reels must be 3 minutes or shorter — trim the video first.');

    // 1) Captions from the speech.
    let srt = '';
    if (info.hasAudio && input.subtitles !== false) {
      const audio = path.join(dir, 'a.mp3');
      await run('ffmpeg', ['-y', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio]);
      const { geminiProvider } = await import('../../../ai-engine/providers/gemini.provider.js');
      const b64 = (await fs.readFile(audio)).toString('base64');
      for (let attempt = 1; attempt <= 3 && !srt; attempt++) {
        srt = await geminiProvider.transcribeToSrt(b64, 'audio/mp3').catch((err) => {
          console.warn(`[ai-company] reel captions attempt ${attempt} failed: ${err.message}`);
          return '';
        });
        if (!srt && attempt < 3) await new Promise((r) => setTimeout(r, attempt * 8000));
      }
      if (srt && !/-->/.test(srt)) srt = '';
      if (srt) await fs.writeFile(path.join(dir, 'subs.srt'), srt, 'utf8');
    }

    // 2) End card.
    const { renderPoster } = await import('../../posterRenderer.service.js');
    const card = await renderPoster(
      { layout: 'bold', headline: input.endCardHeadline || company, subline: input.endCardSubline || 'Message us on WhatsApp to grow your business', cta: 'DM us today', footer: company },
      { brandName: company }
    );
    await fs.writeFile(path.join(dir, 'card.png'), card);

    // 3) Edit. Relative paths (cwd = dir) keep the subtitles filter happy on Windows.
    const style = "FontName=Arial,FontSize=13,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=70";
    const v0 = `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30${srt ? `,subtitles=subs.srt:force_style='${style}'` : ''},format=yuv420p[v0]`;
    const v1 = `[1:v]scale=1080:1080,pad=1080:1920:0:420:color=0x5b0484,setsar=1,fps=30,format=yuv420p[v1]`;
    const a0 = info.hasAudio ? `[0:a]aresample=44100,aformat=channel_layouts=stereo[a0]` : `[3:a]atrim=0:${info.duration.toFixed(2)},asetpts=N/SR/TB[a0]`;
    const args = [
      '-y', '-i', path.basename(src),
      '-loop', '1', '-t', '3', '-i', 'card.png',
      '-f', 'lavfi', '-t', '3', '-i', 'anullsrc=r=44100:cl=stereo',
      ...(info.hasAudio ? [] : ['-f', 'lavfi', '-t', String(Math.ceil(info.duration)), '-i', 'anullsrc=r=44100:cl=stereo']),
      '-filter_complex', `${v0};${v1};${a0};[2:a]anull[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`,
      '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'out.mp4',
    ];
    if (ctx.dryRun && input.render === false) return { summary: 'Dry run: video checked, not rendered.', output: { info, captions: !!srt } };
    await run('ffmpeg', args, { cwd: dir });
    const out = await fs.readFile(path.join(dir, 'out.mp4'));
    const key = `ai-company/reels/${crypto.randomUUID()}.mp4`;
    await uploadBuffer(key, out, 'video/mp4');

    // 4) Caption + put it on the calendar.
    const caption = await ai(
      `Write an Instagram Reel caption for ${company} (digital marketing agency, Salem). What the video says: ${srt ? srt.replace(/\d+\n[\d:,]+ --> [\d:,]+\n/g, ' ').slice(0, 1500) : input.title || 'a reel'}.
Tanglish + simple English, 2-5 lines, honest (no fake offers), soft call to action to message on WhatsApp, then 8-10 hashtags incl. #Salem. Return only the caption.`
    );
    let itemId = null;
    if (!ctx.dryRun) {
      const date = input.date || new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      const { rows } = await query(
        `INSERT INTO content_items (organization_id, client_id, platform, topic, hook, caption, hashtags, created_by, scheduled_for, format, status, media_key)
         VALUES ($1, $2, 'instagram', $3, '', $4, '', $5, $6, 'reel', 'scheduled', $7) RETURNING id`,
        [ctx.organizationId, input.clientId || null, String(input.title || 'Reel').slice(0, 200), caption, await ownerUserId(ctx.organizationId), date, key]
      );
      itemId = rows[0].id;
    }
    return {
      summary: `Edited the reel (${Math.round(info.duration + 3)}s, ${srt ? 'with captions' : 'no speech for captions'}, end card added)${itemId ? ' and scheduled it' : ''}.`,
      output: { mediaKey: key, contentItemId: itemId, captions: !!srt, sizeMb: +(out.length / 1048576).toFixed(1), caption },
    };
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export const video = {
  name: 'AI Video Editor',
  role: 'Edits raw footage into Reels with captions and a branded end card',
  tasks: { edit_reel: editReel },
};
