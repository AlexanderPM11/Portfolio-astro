// Transport for the own mail handler (ASP.NET Core). Used when PUBLIC_INQUIRY_API_URL is set;
// otherwise sendMessage keeps using EmailJS. The contract is a JSON POST:
//   { name, email, subject, message }  ->  any 2xx means "accepted".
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
