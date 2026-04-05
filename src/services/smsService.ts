import { env } from "../config/env.js";
import { SmsMessage, SmsResult } from "../types/index.js";
import { logger } from "../utils/logger.js";

// Mock SMS for development
async function sendMockSms(message: SmsMessage): Promise<SmsResult> {
  logger.info(`📱 [MOCK SMS] To: ${message.to}`);
  logger.info(`📝 Message: ${message.message}`);

  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Simulate 95% success rate
  const success = Math.random() > 0.05;

  return {
    success,
    messageId: success ? `mock-${Date.now()}` : undefined,
    error: success ? undefined : "Mock SMS failure (simulated)",
  };
}

// Africa's Talking SMS
async function sendAfricasTalkingSms(message: SmsMessage): Promise<SmsResult> {
  try {
    // Dynamic import for Africa's Talking SDK
    const AfricasTalking = (await import("africastalking")).default;

    const at = AfricasTalking({
      apiKey: env.AFRICAS_TALKING_API_KEY!,
      username: env.AFRICAS_TALKING_USERNAME!,
    });

    const sms = at.SMS;

    const result = await sms.send({
      to: [message.to],
      message: message.message,
      from: env.AFRICAS_TALKING_SENDER_ID,
    });

    const recipient = result.SMSMessageData.Recipients[0];

    if (recipient.statusCode === 101) {
      return {
        success: true,
        messageId: recipient.messageId,
      };
    }

    return {
      success: false,
      error: recipient.status,
    };
  } catch (error: any) {
    logger.error("Africa's Talking SMS error:", error);
    return {
      success: false,
      error: error.message || "Failed to send SMS",
    };
  }
}

// Twilio SMS
async function sendTwilioSms(message: SmsMessage): Promise<SmsResult> {
  try {
    const twilio = (await import("twilio")).default;

    const client = twilio(env.TWILIO_ACCOUNT_SID!, env.TWILIO_AUTH_TOKEN!);

    const result = await client.messages.create({
      body: message.message,
      to: message.to,
      from: env.TWILIO_PHONE_NUMBER!,
    });

    return {
      success: true,
      messageId: result.sid,
    };
  } catch (error: any) {
    logger.error("Twilio SMS error:", error);
    return {
      success: false,
      error: error.message || "Failed to send SMS",
    };
  }
}

export const smsService = {
  async send(message: SmsMessage): Promise<SmsResult> {
    logger.info(`Sending SMS to ${message.to} via ${env.SMS_PROVIDER}`);

    switch (env.SMS_PROVIDER) {
      case "africas_talking":
        return sendAfricasTalkingSms(message);

      case "twilio":
        return sendTwilioSms(message);

      case "mock":
      default:
        return sendMockSms(message);
    }
  },

  async sendBulk(
    messages: SmsMessage[],
  ): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;

    for (const message of messages) {
      const result = await this.send(message);
      if (result.success) {
        sent++;
      } else {
        failed++;
      }
    }

    return { sent, failed };
  },
};
