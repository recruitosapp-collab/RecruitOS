export function scheduledInterviewsInPeriod(interviews, isInPeriod = () => true) {
  const rows = Array.isArray(interviews) ? interviews : [];
  return rows.filter((item) => {
    if (String(item?.status || '').trim().toLowerCase() !== 'scheduled') return false;
    return isInPeriod(item?.date || item?.scheduledAt || item?.interviewDate);
  });
}
