# -*- coding: utf-8 -*-
# 用途：把「kids song」原始資料夾的音檔轉成統一的 AAC m4a，並產生 songs.json
# 用法：python3 build_audio.py <原始資料夾> <網站資料夾>
import json, os, re, subprocess, sys  # 匯入需要的標準模組

src = sys.argv[1]  # 原始音檔資料夾（只讀，不會修改）
site = sys.argv[2]  # 網站輸出資料夾
folder_re = re.compile(r'第(\d)學年第(\d)季$')  # 從資料夾名稱抓出學年與季
file_re = re.compile(r'^(\d)-(\d)-(\d+)(.+?)(\.(mp3|wav|m4a|mp4|aac))?$', re.I)  # 檔名格式：學年-季-序號歌名.副檔名

seasons = []  # 收集 8 季的資料
for y in (1, 2):  # 兩個學年
    for s in (1, 2, 3, 4):  # 每學年四季
        seasons.append({'id': f'y{y}s{s}', 'year': y, 'season': s, 'songs': []})  # 先建立空的季別
by_id = {x['id']: x for x in seasons}  # 用 id 快速找到季別

for d in sorted(os.listdir(src)):  # 逐一處理原始資料夾內的子資料夾
    m = folder_re.search(d)  # 判斷是否為季別資料夾
    if not m or not os.path.isdir(os.path.join(src, d)):  # 不是季別資料夾就略過
        continue
    sid = f'y{m.group(1)}s{m.group(2)}'  # 組出季別 id
    out_dir = os.path.join(site, 'audio', sid)  # 這一季的輸出資料夾
    os.makedirs(out_dir, exist_ok=True)  # 建立輸出資料夾
    for f in os.listdir(os.path.join(src, d)):  # 逐一處理季別內的檔案
        p = os.path.join(src, d, f)  # 原始檔完整路徑
        fm = file_re.match(f)  # 解析檔名
        if not fm or not os.path.isfile(p):  # 子資料夾（例如旁白）或不符格式的檔案略過
            continue
        no = int(fm.group(3))  # 歌曲序號（依歌曲檔編號）
        title = fm.group(4).strip().replace('ㄧ', '一')  # 歌名，並把注音「ㄧ」修正為國字「一」
        name = f'{no:02d}.m4a'  # 統一的輸出檔名
        out = os.path.join(out_dir, name)  # 輸出完整路徑
        if not os.path.exists(out):  # 已轉過的檔案不重轉，方便日後新增
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p,  # 讀入原始檔
                            '-vn', '-map', '0:a:0',  # 只取第一條聲音軌，捨棄影像
                            '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',  # 統一音量，切歌時大小聲一致
                            '-ac', '2', '-ar', '44100',  # 立體聲、44.1kHz
                            '-c:a', 'aac', '-b:a', '96k',  # AAC-LC 96kbps，iPhone 與 Android 都能播
                            '-movflags', '+faststart', '-f', 'mp4', out + '.tmp'], check=True)  # 先寫暫存檔，可邊下載邊播放
            os.replace(out + '.tmp', out)  # 轉檔完成才改成正式檔名，避免中斷留下壞檔
        by_id[sid]['songs'].append({'no': no, 'title': title, 'file': f'audio/{sid}/{name}'})  # 加入歌曲清單
    by_id[sid]['songs'].sort(key=lambda x: x['no'])  # 依序號排序

with open(os.path.join(site, 'songs.json'), 'w', encoding='utf-8') as fp:  # 寫出歌曲清單
    json.dump({'title': '真耶穌教會幼兒班詩歌範唱', 'seasons': seasons}, fp, ensure_ascii=False, indent=2)  # 保留中文、排版易讀
print('done', sum(len(x['songs']) for x in seasons))  # 顯示總歌曲數
