<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use PhpImap\Mailbox;
use App\Models\Message;

class FetchEmails extends Command
{
    protected $signature = 'emails:fetch';
    protected $description = 'Fetch new emails from IMAP inbox';

    public function handle()
    {
        $host = config('mail.imap.host', env('IMAP_HOST'));
        $username = config('mail.imap.username', env('IMAP_USERNAME'));
        $password = config('mail.imap.password', env('IMAP_PASSWORD'));

        if (empty($host) || empty($username) || empty($password)) {
            $this->warn('IMAP credentials not configured. Skipping email fetch.');
            return 0;
        }

        try {
            $port = config('mail.imap.port', env('IMAP_PORT', 993));
            $encryption = config('mail.imap.encryption', env('IMAP_ENCRYPTION', 'ssl'));

            $mailbox = new Mailbox(
                '{' . $host . ':' . $port . '/' . $encryption . '}INBOX',
                $username,
                $password
            );

            $mailsIds = $mailbox->searchMailbox('UNSEEN');
            $count = 0;
            foreach ($mailsIds as $mailId) {
                $mail = $mailbox->getMail($mailId);
                Message::updateOrCreate(
                    ['external_id' => $mailId],
                    [
                        'channel' => 'email',
                        'sender' => $mail->fromAddress,
                        'body' => $mail->textPlain ?? $mail->textHtml,
                        'received_at' => $mail->date,
                    ]
                );
                $count++;
            }

            $this->info("Successfully fetched {$count} emails.");
            return 0;
        } catch (\Throwable $e) {
            $this->error('Failed to fetch emails: ' . $e->getMessage());
            return 1;
        }
    }
}