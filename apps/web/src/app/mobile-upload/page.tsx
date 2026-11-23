'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Camera, CheckCircle2, ImagePlus, RefreshCw, AlertCircle } from 'lucide-react';
import { MwSelect } from '@/components/mw-select';
import { readFileAsDataUrl, RoomMediaItem } from '@/components/room-media-section';
import { apiRequest } from '@/lib/api';
import { ROOM_MEDIA_SPACE_TAGS } from '@/lib/labels';

interface QrSessionResponse {
  roomId: string;
  roomLabel: string;
  houseCode: string;
  photoCount: number;
  maxPhotoCount: number;
  items: RoomMediaItem[];
}

function MobileUploadContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [session, setSession] = useState<QrSessionResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState<string | null>(token ? null : '缺少扫码传图凭证参数（token）');
  const [notice, setNotice] = useState<string | null>(null);
  const [spaceTag, setSpaceTag] = useState('卧室');
  const [uploading, setUploading] = useState(false);

  const loadSession = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<QrSessionResponse>(`/api/v1/media/qr-session/${encodeURIComponent(token)}`, {
        skipAuth: true,
      });
      setSession(res.data);
    } catch (err) {
      setError((err as Error).message || '二维码凭证已过期或无效，请在电脑端刷新二维码后重新扫码');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const handleUpload = async (files: File[]) => {
    if (!token || files.length === 0) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      for (const file of files) {
        if (file.size === 0 || file.size > 10 * 1024 * 1024) {
          throw new Error(`文件「${file.name}」大小不能为空且不可超过 10MB`);
        }
        const dataBase64 = await readFileAsDataUrl(file);
        await apiRequest(`/api/v1/media/qr-upload/${encodeURIComponent(token)}`, {
          method: 'POST',
          skipAuth: true,
          body: {
            mediaCategory: 'PHOTO',
            spaceTag,
            fileName: file.name || `mobile-${Date.now()}.jpg`,
            mimeType: file.type || 'image/jpeg',
            dataBase64,
          },
        });
      }
      setNotice(`已成功上传 ${files.length} 张实拍照片，桌面端可点击「刷新相册」同步查看`);
      await loadSession();
    } catch (err) {
      setError((err as Error).message || '上传失败');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fb] px-4 py-6 text-[#191b2e]">
      <div className="mx-auto max-w-md space-y-4">
        <header className="rounded-[20px] border border-white bg-white/90 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-[#e4eeff] text-[#245ce5]">
                <Camera className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-[16px] font-bold">Mengine 移动快捷传图</h1>
                <p className="text-[11.5px] text-[#647189]">手机实拍直传房源 360° 详情相册</p>
              </div>
            </div>
            {token && (
              <button
                type="button"
                onClick={() => void loadSession()}
                className="rounded-[10px] border border-[#dce4ec] p-2 text-[#526077] hover:bg-[#f2f5fb]"
                title="刷新状态"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>

          {session && (
            <div className="mt-4 rounded-[12px] bg-[#f7f9fc] p-3 text-[12.5px]">
              <div className="font-semibold text-[#191b2e]">{session.roomLabel}</div>
              <div className="mt-1 flex items-center justify-between text-[11.5px] text-[#647189]">
                <span>房源编码：{session.houseCode}</span>
                <span>
                  当前图片：<strong className="text-[#245ce5]">{session.photoCount}</strong> / {session.maxPhotoCount} 张
                </span>
              </div>
            </div>
          )}
        </header>

        {error && (
          <div className="flex items-start gap-2 rounded-[14px] border border-[#f3c9cb] bg-[#fff6f5] p-3.5 text-[12.5px] text-[#a43e42]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2 rounded-[14px] border border-[#bfe3cf] bg-[#f2fbf6] p-3.5 text-[12.5px] text-[#176b43]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {session && (
          <section className="space-y-4 rounded-[20px] border border-white bg-white p-5 shadow-sm">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#4f5368]">照片所属空间标签</label>
              <MwSelect
                size="md"
                aria-label="照片所属空间标签"
                options={ROOM_MEDIA_SPACE_TAGS}
                value={spaceTag}
                onChange={(e) => setSpaceTag(e.target.value)}
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                void handleUpload(list);
              }}
            />

            <button
              type="button"
              disabled={uploading || session.photoCount >= session.maxPhotoCount}
              onClick={() => fileInputRef.current?.click()}
              className="mw-btn-primary flex w-full items-center justify-center gap-2 py-3 text-[14px] font-semibold disabled:opacity-50"
            >
              <ImagePlus className="h-5 w-5" />
              {uploading ? '正在上传...' : '选择或拍摄房间照片上传'}
            </button>

            <div>
              <div className="mb-2 text-[12px] font-semibold text-[#4f5368]">已传相册预览 ({session.items.length})</div>
              {session.items.length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-[#dce4ec] py-8 text-center text-[12px] text-[#8b8fa3]">
                  该房间暂无照片，点击上方按钮即可上传
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {session.items.map((item) => (
                    <div key={item.id} className="overflow-hidden rounded-[10px] border border-[#e5ebf3] bg-[#fafcff]">
                      <div className="relative aspect-[4/3]">
                        <img src={item.url} alt={item.fileName} className="h-full w-full object-cover" />
                        {item.isCover && (
                          <span className="absolute left-1 top-1 rounded bg-[#245ce5] px-1.5 py-0.5 text-[9px] font-semibold text-white">
                            封面
                          </span>
                        )}
                      </div>
                      <div className="truncate px-1.5 py-1 text-center text-[10.5px] text-[#526077]">{item.spaceTag}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default function MobileUploadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f4f6fb] text-[13px] text-[#647189]">
          正在加载扫码传图会话...
        </div>
      }
    >
      <MobileUploadContent />
    </Suspense>
  );
}
