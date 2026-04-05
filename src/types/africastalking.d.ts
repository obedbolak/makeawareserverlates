declare module "africastalking" {
  export default function (options: {
    apiKey: string;
    username: string;
  }): {
    SMS: {
      send(options: {
        to: string[];
        message: string;
        from?: string;
      }): Promise<{
        SMSMessageData: {
          Recipients: Array<{
            statusCode: number;
            messageId: string;
            status: string;
          }>;
        };
      }>;
    };
  };
}
