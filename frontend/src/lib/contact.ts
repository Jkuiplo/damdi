/** Same rule as the server (PartnerRequestForm.CONTACT): a phone number or an email address. */
const CONTACT = /^\s*(\+?[0-9 ()-]{5,29}|[^@\s]+@[^@\s]+\.[^@\s]+)\s*$/;

export const isPhoneOrEmail = (s: string) => CONTACT.test(s);
