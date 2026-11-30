export function scheduledInterviewsInPeriod(interviews, isInPeriod = () => true) {
  const rows = Array.isArray(interviews) ? interviews : [];
  return rows.filter((item) => {
    if (String(item?.status || '').trim().toLowerCase() !== 'scheduled') return false;
    const scheduledDate = item?.date || item?.scheduledAt || item?.interviewDate;
    if (!scheduledDate) return false;
    return isInPeriod(scheduledDate);
  });
}
