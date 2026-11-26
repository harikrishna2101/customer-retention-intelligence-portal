const nodemailer = require('nodemailer');
const axios = require('axios');

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;

let transporter = null;

if (APPS_SCRIPT_URL) {
    console.log('[MAILER] Google Apps Script HTTPS relay configured.');
} else {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_APP_PASSWORD) {
        console.error('[MAILER] WARNING: EMAIL_USER or EMAIL_APP_PASSWORD is not set in .env');
    }

    transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_APP_PASSWORD,
        },
        connectionTimeout: 5000, // Fail fast (5s) instead of hanging if Render blocks port 465
    });

    // Verify transporter connection on startup
    transporter.verify((err) => {
        if (err) {
            console.error('[MAILER] Gmail connection FAILED:', err.code, '-', err.message);
            console.warn('[MAILER] If you are on Render Free Tier, SMTP ports are blocked. Set APPS_SCRIPT_URL to send emails via HTTPS.');
        } else {
            console.log('[MAILER] Gmail connection verified. Ready to send emails.');
        }
    });
}

const sendEmail = async ({ to, subject, html, text, fromName = 'CRIP Platform' }) => {
    if (APPS_SCRIPT_URL) {
        const res = await axios.post(
            APPS_SCRIPT_URL,
            { to, subject, html, text, fromName },
            { timeout: 15000, headers: { 'Content-Type': 'application/json' } }
        );
        if (res.data && res.data.success === false) {
            throw new Error(res.data.error || 'Apps Script returned failure');
        }
        return res.data;
    }

    const mailOptions = {
        from: `"${fromName}" <${process.env.EMAIL_USER}>`,
        to,
        subject,
        ...(html ? { html } : {}),
        ...(text ? { text } : {}),
    };
    return await transporter.sendMail(mailOptions);
};

const sendOTP = async (toEmail, otpCode) => {
    try {
        const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; padding: 20px; border-radius: 8px;">
                <h2 style="color: #333;">Authentication Required</h2>
                <p style="color: #555; font-size: 16px;">
                    You recently requested to access the Customer Retention Intelligence Portal (CRIP).
                    Here is your secure, one-time verification code:
                </p>
                <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 10px; margin: 20px 0; border-radius: 5px; color: #222;">
                    ${otpCode}
                </div>
                <p style="color: #777; font-size: 14px;">
                    This code will expire in <strong>10 minutes</strong>. If you did not request this, please ignore this email.
                </p>
                <hr style="border: 0; border-top: 1px solid #eee; margin: 30px 0;" />
                <p style="color: #999; font-size: 12px; text-align: center;">
                    &copy; ${new Date().getFullYear()} CRIP Platform. All rights reserved.
                </p>
            </div>
        `;

        const info = await sendEmail({
            to: toEmail,
            subject: 'Your CRIP Verification Code',
            html,
            fromName: 'CRIP Platform'
        });
        console.log(`[MAILER] OTP sent successfully to ${toEmail}${info?.messageId ? ` | MessageID: ${info.messageId}` : ''}`);
        return true;

    } catch (err) {
        console.error(`[MAILER] FAILED to send email to ${toEmail}`);
        console.error(`[MAILER] Error Code   : ${err.code || 'N/A'}`);
        console.error(`[MAILER] Error Message: ${err.message}`);
        console.log(`\n=========================================\n[DEV FALLBACK] OTP for ${toEmail}: ${otpCode}\n=========================================\n`);
        return false;
    }
};

module.exports = { sendOTP, sendEmail };