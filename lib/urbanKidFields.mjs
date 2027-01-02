// Keep allowed fields and email formatting identical in the form and the API.
export const topics = ['Wholesale order', 'Become a reseller', 'Custom branding', 'Other enquiry'];
export const ranges = ['Cotton muslin', 'Newborn essentials', 'Frocks & dresses', 'Other kidswear'];
export const quantities = ['Still deciding', 'Under 50', '50–99', '100–249', '250–499', '500+'];

export function prepareEnquiry(input) {
  const errors = {};
  const read = (key, limit, required = false) => {
    const value = typeof input?.[key] === 'string' ? input[key].trim() : '';
    if (required && !value) errors[key] = 'Please complete this field.';
    else if (value.length > limit || (key !== 'details' && /[\r\n]/.test(value))) errors[key] = 'Check this entry.';
    return value;
  };
  const name = read('name', 80, true);
  const business = read('business', 100);
  const email = read('email', 254, true);
  const phone = read('phone', 24);
  const city = read('city', 100);
  const topic = read('topic', 40, true);
  const quantity = read('quantity', 30);
  const details = read('details', 1200, true);
  const products = ranges.filter(item => Array.isArray(input?.products) && input.products.includes(item));
  if (!topics.includes(topic)) errors.topic = 'Choose an enquiry type.';
  if (!quantities.includes(quantity)) errors.quantity = 'Choose a quantity or select Still deciding.';
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email))
    errors.email = 'Enter an email address we can reply to.';
  if (phone && (!/^\+?[0-9 ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g,''))))
    errors.phone = 'Use 7 to 15 digits, including the country code.';
  if (details.length < 8) errors.details = 'Tell us a little more about what you need.';
  const message = [
    'Enquiry: '+topic, 'Name: '+name, 'Email: '+email, phone && 'Phone: '+phone,
    business && 'Business: '+business, city && 'Delivery location: '+city,
    products.length && 'Products: '+products.join(', '), 'Estimated pieces: '+quantity,
    'Details:\n'+details
  ].filter(Boolean).join('\n');
  return {errors, message, email, topic};
}
