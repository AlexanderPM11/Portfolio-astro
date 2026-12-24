// Browser side of the inquiry endpoint: a JSON POST, where any 2xx means "accepted".
export type InquiryPayload = { name: string; email: string; subject: string; message: string };

export const postInquiry = async (
  url: string,
  payload: InquiryPayload,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> => {
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return response.ok;
  } catch {
    return false;
  }
};
