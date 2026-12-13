-- Private storage for JiPJiP chat images and audio messages.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('chat-media','chat-media',false,8388608,array['image/jpeg','image/png','image/webp','image/gif','audio/mp4','audio/webm','audio/ogg','audio/mpeg'])
on conflict (id) do update set public=false,file_size_limit=8388608,allowed_mime_types=excluded.allowed_mime_types;
