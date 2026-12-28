import { useEffect, useState } from 'react';
import { listApprovedReviews, submitInvitationReview, type Review } from '../lib/engagementBackend';

function currentSlug() {
  const query = new URLSearchParams(window.location.search).get('i');
  return query || window.location.pathname.match(/^\/i\/([^/]+)/)?.[1] || '';
}

export function ReviewWidget() {
  const slug = currentSlug();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [name, setName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (slug) void listApprovedReviews(slug).then(setReviews).catch(() => undefined); }, [slug]);
  if (!slug) return null;
  return <section dir="rtl" className="mx-auto my-12 max-w-3xl rounded-3xl border border-[#DFD3C3] bg-[#FFFDF9] p-6 shadow-sm">
    <h2 className="text-xl font-bold text-[#182437]">شاركنا رأيك</h2>
    <p className="mt-1 text-sm text-[#5A6475]">تقييمك يساعدنا نحسّن تجربة الدعوات.</p>
    {reviews.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-2">{reviews.slice(0, 4).map((review) => <article key={review.id} className="rounded-2xl bg-[#F8F4EC] p-4"><div className="text-[#C45116]">{'★'.repeat(review.rating)}<span className="text-[#D9C7B0]">{'★'.repeat(5 - review.rating)}</span></div><p className="mt-2 text-sm text-[#182437]">{review.comment}</p><p className="mt-2 text-xs text-[#5A6475]">— {review.guest_name}</p></article>)}</div>}
    {sent ? <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">تم إرسال تقييمك للمراجعة، شكرًا لك.</p> : <form className="mt-5 grid gap-3" onSubmit={async (event) => { event.preventDefault(); if (comment.trim().length < 3) return; setBusy(true); try { await submitInvitationReview(slug, name.trim() || 'ضيف', rating, comment.trim()); setSent(true); } finally { setBusy(false); } }}>
      <div className="flex items-center gap-2"><span className="text-sm font-semibold">التقييم</span>{[1,2,3,4,5].map((value) => <button type="button" key={value} onClick={() => setRating(value)} className={`text-2xl ${value <= rating ? 'text-[#C45116]' : 'text-[#D9C7B0]'}`} aria-label={`${value} نجوم`}>★</button>)}</div>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="اسمك (اختياري)" className="rounded-xl border border-[#D9C7B0] bg-white px-3 py-2.5 outline-none focus:border-[#C45116]" />
      <textarea required minLength={3} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="اكتب رأيك في الدعوة" rows={3} className="rounded-xl border border-[#D9C7B0] bg-white px-3 py-2.5 outline-none focus:border-[#C45116]" />
      <button disabled={busy} className="w-fit rounded-full bg-[#C45116] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">{busy ? 'جارٍ الإرسال…' : 'إرسال التقييم'}</button>
    </form>}
  </section>;
}
